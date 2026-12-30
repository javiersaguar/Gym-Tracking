import { flushNow, getStore, saveFailed, snapshotNow } from './storage';

/* ────────────────────────────────────────────────────────────────────────────
 * Versiones nuevas
 *
 * La app se sirve entera desde el móvil, así que una versión nueva se descarga
 * por detrás y espera. Si te pilla con la app abierta sale un aviso y decides
 * tú cuándo; si ya estaba esperando al abrir, se pone sola solo si no
 * hay un entreno en curso.
 *
 * En los dos casos se guarda antes lo último y una copia aparte.
 * ──────────────────────────────────────────────────────────────────────── */

type Apply = () => void;

let ready: Apply | null = null;
const listeners = new Set<() => void>();

export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Cómo aplicar la versión que espera, o null si no hay ninguna. */
export function pendingUpdate(): Apply | null {
  return ready;
}

export function dismissUpdate(): void {
  ready = null;
  for (const l of listeners) l();
}

async function apply(worker: ServiceWorker): Promise<void> {
  flushNow();
  if (saveFailed()) return;
  await snapshotNow('actualizar');
  // Puede haber cambios mientras se hacía la copia.
  flushNow();
  if (saveFailed()) return;
  worker.postMessage('skip-waiting');
}

function offer(worker: ServiceWorker): void {
  ready = () => void apply(worker);
  for (const l of listeners) l();
}

async function register(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const sw = navigator.serviceWorker;
  /* La primera vez que se instala también cambia el controlador, y ahí no hay
     nada que recargar: ya se está viendo esa versión. */
  let hadController = sw.controller != null;
  sw.addEventListener('controllerchange', () => {
    if (hadController) window.location.reload();
    hadController = true;
  });

  const reg = await sw.register(`${base}sw.js`, { scope: base });
  if (reg.waiting && sw.controller) {
    if (getStore().active) offer(reg.waiting);
    else void apply(reg.waiting);
  }

  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      /* `installed` con un controlador ya activo significa: hay una versión
         nueva esperando a que se libere la pestaña. */
      if (worker.state === 'installed' && sw.controller) offer(worker);
    });
  });

  /* Buscar actualizaciones al volver a la app, no solo al arrancar. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void reg.update().catch(() => undefined);
  });
}

export function registerUpdates(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  /* Sin service worker la app sigue funcionando; solo pierde el modo sin
     conexión, así que no hay nada que avisar. */
  const go = () => void register().catch(() => undefined);
  /* La primera visita descarga la app entera: que no le quite sitio al primer
     pintado. A partir de ahí se registra al momento. */
  if (navigator.serviceWorker.controller || document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
