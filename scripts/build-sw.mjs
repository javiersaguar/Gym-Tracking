/**
 * Genera el service worker con la lista exacta de archivos del build.
 *
 * Se escribe después de `vite build` porque los nombres llevan hash: no hay
 * forma de saberlos antes. La lista se precachea entera en la instalación,
 * así que la app abre sin conexión desde la primera visita, no solo desde la
 * segunda.
 *
 * El service worker solo toca su propio caché, que es donde viven los archivos
 * de la app. Los entrenos están en otro almacén del navegador y actualizar no
 * pasa ni cerca de ellos.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const base = process.env.BASE_PATH ?? '/';

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const files = (await walk(dist))
  .map((f) => relative(dist, f).split('\\').join('/'))
  .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
  .sort();
const bodies = await Promise.all(files.map((f) => readFile(join(dist, f))));

/* Los que salen de Vite llevan el hash en el nombre: mismo nombre, mismo
   contenido, y se pueden traer del caché anterior sin volver a descargarlos.
   El resto conserva el nombre al cambiar, así que se comprueba lo que llega. */
const hashed = [];
const plain = {};
files.forEach((f, i) => {
  if (/^assets\/.+-[\w-]{8}\.\w+$/.test(f)) hashed.push(`${base}${f}`);
  // Pages redirige index.html a la raíz. Una navegación sin red necesita
  // la respuesta directa, sin la redirección que Chrome rechaza al recargar.
  else plain[f === 'index.html' ? base : `${base}${f}`] = sha256(bodies[i]);
});

/* La versión del caché es el hash del contenido: si nada cambia, el
   navegador no revalida nada; si cambia un byte, se instala un caché nuevo y
   el viejo se borra en `activate`. */
const generator = await readFile(fileURLToPath(import.meta.url));
const version = sha256(Buffer.concat([generator, ...bodies])).slice(0, 12);

const sw = `/* Generado por scripts/build-sw.mjs. No editar a mano. */
const VERSION = '${version}';
const PREFIX = 'gym-tracking-';
const CACHE = PREFIX + VERSION;
const INDEX = '${base}';
const HASHED = ${JSON.stringify(hashed, null, 2)};
const PLAIN = ${JSON.stringify(plain, null, 2)};

async function get(url) {
  /* \`reload\` se salta el caché HTTP del navegador: si se guardara un
     index.html de hace diez minutos, pediría archivos que ya no existen y la
     app dejaría de abrir sin conexión. */
  const res = await fetch(url, { cache: 'reload' });
  if (!res.ok) throw new Error(url + ' → ' + res.status);
  return res;
}

async function matches(res, sum) {
  const digest = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') === sum;
}

/* O entra la versión entera o no entra nada: si falla un solo archivo, la
   instalación se cancela y sigue funcionando la que ya estaba. */
async function install() {
  const cache = await caches.open(CACHE);
  const older = await Promise.all(
    (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.open(k)),
  );
  const reuse = async (url) => {
    for (const c of older) {
      const hit = await c.match(url);
      if (hit) return hit;
    }
    return null;
  };
  await Promise.all([
    ...HASHED.map(async (url) => cache.put(url, (await reuse(url)) ?? (await get(url)))),
    ...Object.entries(PLAIN).map(async ([url, sum]) => {
      let res = await get(url);
      /* Recién desplegado, algún servidor intermedio puede seguir dando el
         archivo anterior. Se pide otra vez saltándoselo. */
      if (!(await matches(res, sum))) res = await get(url + '?v=' + VERSION);
      if (!(await matches(res, sum))) throw new Error(url + ' no es de esta versión');
      await cache.put(url, res);
    }),
  ]);
}

/* NO se llama a skipWaiting aquí: cambiar los archivos por debajo de una
   pestaña abierta rompe la sesión en curso. Espera a que la app avise. */
self.addEventListener('install', (event) => event.waitUntil(install()));

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  /* Se responde siempre con lo guardado, sin preguntar a la red: en el
     gimnasio, con una raya de cobertura, esperar a que falle una petición es
     lo que hace que una app tarde en abrir. Las versiones nuevas llegan por la
     instalación de arriba, enteras, y no archivo a archivo. */
  // Los recursos del build son estáticos. El servidor local puede añadir
  // Vary: Origin y el navegador enviar Origin al importar un módulo,
  // aunque la descarga inicial del mismo archivo no lo incluyera.
  const key = request.mode === 'navigate' ? INDEX : request;
  const options = { ignoreVary: true };
  event.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(key, options))
      .then((hit) => hit ?? caches.match(key, options))
      .then((hit) => hit ?? fetch(request)),
  );
});
`;

await writeFile(join(dist, 'sw.js'), sw);
const kb = Math.round(bodies.reduce((n, b) => n + b.length, 0) / 1024);
console.log(`sw.js generado · ${files.length} archivos, ${kb} KB · versión ${version}`);
