import binUrl from '../assets/cuerpo.bin?url';
import reliefUrl from '../assets/cuerpo.webp?url';
import { HEAD_BY_ID } from './heads';
import { fetchPacked, reader } from './packed';
import type { Muscle } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * La figura
 *
 * Medio cuerpo, el derecho, con cada músculo en su pieza y en su sitio; el
 * izquierdo es el mismo reflejado. Sale de los modelos anatómicos de
 * BodyParts3D (© The Database Center for Life Science, CC BY 4.0), aligerados
 * hasta 34 000 triángulos y suavizados al abrirlos. El detalle fino —las
 * fibras, los surcos, la sombra de un músculo sobre otro— no va en la malla:
 * va en una textura.
 *
 * Los ejes son los del modelo, en milímetros: `x` hacia el lado izquierdo del
 * cuerpo, `y` hacia la espalda, `z` hacia arriba.
 * ──────────────────────────────────────────────────────────────────────── */

export type Vec3 = [number, number, number];

type Header = {
  v: number;
  t: number;
  lo: Vec3;
  step: number;
  w: number;
  h: number;
  dens: number;
  /** Milímetros por unidad a lo ancho y a lo largo de la fibra. */
  fiber: [number, number];
  mats: string[];
  other: number;
  skin: number;
  /** Cuatro números por recorte de la textura: eje, giro y desplazamiento. */
  charts: number[];
  /** Desde dónde se ve mejor cada porción y cada grupo, en grados. */
  yaw: Record<string, number>;
  /** En qué mitad se ve desde ahí: 1 la izquierda, -1 la derecha, 0 en las dos. */
  side: Record<string, number>;
  anchor: Record<string, Vec3>;
};

/** Tramo de índices que se pinta con el mismo material. */
export type Run = { mat: number; from: number; count: number };

export type Figure = {
  /** Porciones medidas; detrás van el músculo que no se mide y la base. */
  mats: string[];
  other: number;
  skin: number;
  lo: Vec3;
  step: number;
  /** Tamaño de cada plano de la textura. */
  width: number;
  height: number;
  /** Milímetros por unidad a lo ancho y a lo largo de la fibra. */
  fiber: [number, number];
  /** Veinticuatro bytes por vértice, tal y como los lee el sombreador. */
  vertices: ArrayBuffer;
  /** Posiciones en milímetros, para saber qué se ha tocado. */
  points: Float32Array;
  normals: Float32Array;
  matOf: Uint8Array;
  indices: Uint32Array;
  runs: Run[];
  yaw: Record<string, number>;
  /** En qué mitad se ve desde ahí: 1 la izquierda, -1 la derecha, 0 en las dos. */
  side: Record<string, number>;
  anchor: Record<string, Vec3>;
};

export const STRIDE = 24;
/** Los vértices de la base no llevan textura. */
export const NO_AXIS = 3;

/** Las dos direcciones que quedan al mirar por cada eje. */
const ACROSS = [1, 0, 0];
const UPWARD = [2, 2, 1];

/** Números sueltos por vértice, en este orden, detrás de posición y normal. */
const AXIS_ = 0;
const U = 1;
const V = 2;
const SOFT = 3;
const OPEN = 4;
const WIDE = 5;
const LONG = 6;
const EXTRA = 7;

type Mesh = {
  points: number[] | Float32Array;
  normals: number[] | Float32Array;
  mat: number[] | Uint8Array;
  extra: number[] | Float32Array;
  indices: number[] | Uint32Array;
};

export function decodeFigure(raw: ArrayBuffer): Figure {
  const file = reader(raw);
  const head = file.head as Header;
  const { v, t, lo, step } = head;

  const grid = new Uint16Array(v * 3);
  for (let k = 0; k < 3; k++) file.running(v, (i, x) => (grid[i * 3 + k] = x));
  const indices = file.triangles(t);

  const extra = new Float32Array(v * EXTRA);
  const chart = new Uint16Array(v);
  file.running(v, (i, x) => (chart[i] = x));
  const mat = file.bytes(v);
  file.bytes(v).forEach((x, i) => (extra[i * EXTRA + SOFT] = x));
  file.bytes(v).forEach((x, i) => (extra[i * EXTRA + OPEN] = x));
  file.running(v, (i, x) => (extra[i * EXTRA + WIDE] = x));
  file.running(v, (i, x) => (extra[i * EXTRA + LONG] = x));

  const points = new Float32Array(v * 3);
  for (let i = 0; i < v * 3; i++) points[i] = (lo[i % 3] as number) + (grid[i] as number) * step;
  const normals = smoothNormals(grid, points, indices, mat);

  for (let i = 0; i < v; i++) {
    const c = (chart[i] as number) * 4;
    const axis = head.charts[c];
    extra[i * EXTRA + AXIS_] = axis ?? NO_AXIS;
    if (axis == null) continue;
    const a = points[i * 3 + (ACROSS[axis] as number)] as number;
    const e = points[i * 3 + (UPWARD[axis] as number)] as number;
    const turned = head.charts[c + 1] === 1;
    extra[i * EXTRA + U] = ((turned ? e : a) * head.dens + (head.charts[c + 2] as number)) / head.w;
    extra[i * EXTRA + V] = ((turned ? a : e) * head.dens + (head.charts[c + 3] as number)) / head.h;
  }

  const m = roundOff({ points, normals, mat, extra, indices });

  // Los triángulos vienen agrupados por material.
  const runs: Run[] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const id = m.mat[m.indices[i] as number] as number;
    const last = runs[runs.length - 1];
    if (last?.mat === id) last.count += 3;
    else runs.push({ mat: id, from: i, count: 3 });
  }

  return {
    mats: head.mats,
    other: head.other,
    skin: head.skin,
    lo,
    step,
    fiber: head.fiber,
    width: head.w,
    height: head.h,
    vertices: pack(m, lo, step),
    points: Float32Array.from(m.points),
    normals: Float32Array.from(m.normals),
    matOf: Uint8Array.from(m.mat),
    indices: Uint32Array.from(m.indices),
    runs,
    yaw: head.yaw,
    side: head.side,
    anchor: head.anchor,
  };
}

/** La malla en el orden de bytes que lee el sombreador. */
function pack(m: Mesh, lo: Vec3, step: number): ArrayBuffer {
  const n = m.mat.length;
  const out = new ArrayBuffer(n * STRIDE);
  const u16 = new Uint16Array(out);
  const i16 = new Int16Array(out);
  const u8 = new Uint8Array(out);
  for (let i = 0; i < n; i++) {
    const w = i * (STRIDE / 2);
    const b = i * STRIDE;
    const e = (k: number) => m.extra[i * EXTRA + k] as number;
    for (let k = 0; k < 3; k++) {
      u16[w + k] = Math.round(((m.points[i * 3 + k] as number) - (lo[k] as number)) / step);
      i16[w + 4 + k] = Math.round((m.normals[i * 3 + k] as number) * 32767);
    }
    u8[b + 6] = m.mat[i] as number;
    u8[b + 7] = e(AXIS_);
    u8[b + 14] = e(SOFT);
    u8[b + 15] = e(OPEN);
    u16[w + 8] = Math.round(e(U) * 65535);
    u16[w + 9] = Math.round(e(V) * 65535);
    i16[w + 10] = Math.round(e(WIDE));
    i16[w + 11] = Math.round(e(LONG));
  }
  return out;
}

/** Cuánto puede separarse una arista de la curva que representa, en milímetros. */
const SAG = 0.3;

/**
 * Redondea la malla: parte las aristas que cortan una curva.
 *
 * El archivo trae los triángulos justos para que pese poco, y de cerca se
 * notan en el contorno del hombro o del muslo. Como las normales sí saben
 * cuánto se curva la superficie, el punto medio se coloca sobre el arco y no
 * sobre la cuerda. La decisión depende solo de los dos extremos, así que dos
 * triángulos vecinos siempre parten la misma arista y no se abren grietas.
 */
function roundOff(m: Mesh): Mesh {
  const points = Array.from(m.points);
  const normals = Array.from(m.normals);
  const mat = Array.from(m.mat);
  const extra = Array.from(m.extra);
  const indices: number[] = [];
  const halves = new Map<number, number>();
  const n = mat.length;

  const half = (a: number, b: number): number => {
    const key = a < b ? a * n + b : b * n + a;
    const known = halves.get(key);
    if (known != null) return known;
    let along0 = 0;
    let along1 = 0;
    for (let k = 0; k < 3; k++) {
      const d = (points[b * 3 + k] as number) - (points[a * 3 + k] as number);
      along0 += d * (normals[a * 3 + k] as number);
      along1 -= d * (normals[b * 3 + k] as number);
    }
    const lift = [0, 1, 2].map(
      (k) => -(along0 * (normals[a * 3 + k] as number) + along1 * (normals[b * 3 + k] as number)) / 8,
    ) as Vec3;
    let made = -1;
    if (Math.hypot(...lift) > SAG) {
      made = mat.length;
      const mix = (from: number[], width: number, k: number) =>
        ((from[a * width + k] as number) + (from[b * width + k] as number)) / 2;
      const normal = unit([0, 1, 2].map((k) => mix(normals, 3, k)) as Vec3);
      for (let k = 0; k < 3; k++) points.push(mix(points, 3, k) + (lift[k] as number));
      normals.push(...normal);
      mat.push(mat[a] as number);
      for (let k = 0; k < EXTRA; k++) extra.push(mix(extra, EXTRA, k));
    }
    halves.set(key, made);
    return made;
  };

  for (let i = 0; i < m.indices.length; i += 3) {
    const t = [m.indices[i], m.indices[i + 1], m.indices[i + 2]] as Vec3;
    const h = [half(t[0], t[1]), half(t[1], t[2]), half(t[2], t[0])] as Vec3;
    const cuts = h.filter((x) => x >= 0).length;
    if (cuts === 0) indices.push(...t);
    else if (cuts === 3) {
      indices.push(t[0], h[0], h[2], h[0], t[1], h[1], h[2], h[1], t[2], h[0], h[1], h[2]);
    } else {
      // Se gira el triángulo hasta dejar delante la arista distinta.
      const r = cuts === 1 ? h.findIndex((x) => x >= 0) : h.findIndex((x) => x < 0);
      const [a, b, c] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]] as Vec3;
      const [ab, bc, ca] = [h[r], h[(r + 1) % 3], h[(r + 2) % 3]] as Vec3;
      if (cuts === 1) indices.push(a, ab, c, ab, b, c);
      else indices.push(a, b, bc, a, bc, ca, ca, bc, c);
    }
  }
  return { points, normals, mat, extra, indices };
}

/**
 * Normales suaves, pesadas por el ángulo de cada esquina.
 *
 * No viajan en el archivo porque se deducen de la malla. Los vértices partidos
 * por un corte de la textura se vuelven a juntar por posición: sin eso, cada
 * corte se vería como una costura en la luz.
 */
export function smoothNormals(grid: Uint16Array, p: Float32Array, indices: Uint32Array, matOf: Uint8Array): Float32Array {
  const n = matOf.length;
  const same = new Map<number, number>();
  const weld = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const key =
      (((grid[i * 3 + 2] as number) * 4096 + (grid[i * 3 + 1] as number)) * 4096 + (grid[i * 3] as number)) * 64 +
      (matOf[i] as number);
    const seen = same.get(key);
    if (seen == null) same.set(key, i);
    weld[i] = seen ?? i;
  }

  const sum = new Float32Array(n * 3);
  const at = [0, 0, 0];
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) at[k] = (indices[i + k] as number) * 3;
    const e: Vec3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = at[k] as number;
      const b = at[(k + 1) % 3] as number;
      e.push(unit([0, 1, 2].map((d) => (p[b + d] as number) - (p[a + d] as number)) as Vec3));
    }
    const face = unit(cross(e[0] as Vec3, e[1] as Vec3));
    for (let k = 0; k < 3; k++) {
      const angle = Math.acos(Math.max(-1, Math.min(1, -dot(e[k] as Vec3, e[(k + 2) % 3] as Vec3))));
      const to = (weld[(at[k] as number) / 3] as number) * 3;
      for (let d = 0; d < 3; d++) sum[to + d] = (sum[to + d] as number) + (face[d] as number) * angle;
    }
  }

  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const from = (weld[i] as number) * 3;
    // En la línea media la normal no puede torcerse: al otro lado está su reflejo.
    const x = Math.abs(p[i * 3] as number) < 0.1 ? 0 : (sum[from] as number);
    out.set(unit([x, sum[from + 1] as number, sum[from + 2] as number]), i * 3);
  }
  return out;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/* ── Capas ───────────────────────────────────────────────────────────────── */

/** Qué hay que apartar para ver cada porción profunda. */
export const COVERED_BY: Record<string, string[]> = {
  'espalda.romboides': ['espalda.trapecio-sup', 'espalda.trapecio-med', 'espalda.trapecio-inf'],
  'cuadriceps.vasto-intermedio': ['cuadriceps.recto'],
  'gluteo.menor': ['gluteo.mayor', 'gluteo.medio'],
  'abdomen.transverso': ['abdomen.recto', 'abdomen.oblicuo'],
};

export const muscleOf = (head: string): Muscle => HEAD_BY_ID[head]?.muscle ?? (head.split('.')[0] as Muscle);

/* ── Tocar ───────────────────────────────────────────────────────────────── */

export type Hit = { mat: number; point: Vec3; normal: Vec3; distance: number };

/** Lo primero que encuentra un rayo, mirando también el lado reflejado. */
export function castRay(fig: Figure, from: Vec3, dir: Vec3, solid: (mat: number) => boolean): Hit | null {
  let best: Hit | null = null;
  const p = fig.points;
  for (const side of [1, -1]) {
    const ox = from[0] * side;
    const dx = dir[0] * side;
    const [, oy, oz] = from;
    const [, dy, dz] = dir;
    for (const run of fig.runs) {
      if (!solid(run.mat)) continue;
      for (let i = run.from; i < run.from + run.count; i += 3) {
        const a = (fig.indices[i] as number) * 3;
        const b = (fig.indices[i + 1] as number) * 3;
        const c = (fig.indices[i + 2] as number) * 3;
        const ax = p[a] as number;
        const ay = p[a + 1] as number;
        const az = p[a + 2] as number;
        const e1x = (p[b] as number) - ax;
        const e1y = (p[b + 1] as number) - ay;
        const e1z = (p[b + 2] as number) - az;
        const e2x = (p[c] as number) - ax;
        const e2y = (p[c + 1] as number) - ay;
        const e2z = (p[c + 2] as number) - az;
        const hx = dy * e2z - dz * e2y;
        const hy = dz * e2x - dx * e2z;
        const hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        // Solo caras vistas por fuera; las de espaldas no se pueden tocar.
        if (det < 1e-9) continue;
        const sx = ox - ax;
        const sy = oy - ay;
        const sz = oz - az;
        const u = (sx * hx + sy * hy + sz * hz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const w = (dx * qx + dy * qy + dz * qz) / det;
        if (w < 0 || u + w > 1) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (distance <= 0 || (best && distance >= best.distance)) continue;
        const N = fig.normals;
        const mix = (k: number) =>
          (N[a + k] as number) * (1 - u - w) + (N[b + k] as number) * u + (N[c + k] as number) * w;
        best = {
          mat: run.mat,
          distance,
          point: [from[0] + dir[0] * distance, oy + dy * distance, oz + dz * distance],
          normal: unit([mix(0) * side, mix(1), mix(2)]),
        };
      }
    }
  }
  return best;
}

/* ── Encuadre ────────────────────────────────────────────────────────────── */

/** Eje sobre el que gira el cuerpo entero, y lo que mide de alto. */
export const AXIS: Vec3 = [0, -62, 780];
export const TALL = 1720;

export type Box = { min: Vec3; max: Vec3 };

/** Caja de un grupo o de una porción, en el lado derecho del cuerpo. */
export function boxOf(fig: Figure, id: string): Box | null {
  const wanted = new Set<number>();
  fig.mats.forEach((m, i) => {
    if (m === id || m.startsWith(`${id}.`)) wanted.add(i);
  });
  if (!wanted.size) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < fig.matOf.length; i++) {
    if (!wanted.has(fig.matOf[i] as number)) continue;
    for (let k = 0; k < 3; k++) {
      const x = fig.points[i * 3 + k] as number;
      if (x < (min[k] as number)) min[k] = x;
      if (x > (max[k] as number)) max[k] = x;
    }
  }
  return { min, max };
}

/**
 * Desde dónde mirar un grupo o una porción, y dónde colgarle el cartel.
 *
 * Cada ángulo del archivo es el bueno para una mitad del cuerpo; para la otra
 * vale el mismo del revés. `side` es el signo de `x` de lo que se está mirando
 * ya, o cero si está el cuerpo entero.
 */
export function facing(
  fig: Figure,
  id: string,
  side = 0,
): { yaw: number; side: number; pin: { point: Vec3; normal: Vec3 } | null } {
  const degrees = fig.yaw[id] ?? 0;
  const own = fig.side[id] ?? 0;
  const s = Math.sign(side) || own || -1;
  const turned = own && own !== s ? -degrees : degrees;
  const yaw = turned === 0 ? 0 : (-turned * Math.PI) / 180;
  const at = fig.anchor[id];
  return {
    yaw,
    side: s,
    pin: at
      ? { point: [Math.abs(at[0]) * s, at[1], at[2]], normal: [-Math.sin(yaw), -Math.cos(yaw), 0] }
      : null,
  };
}

/* ── Carga ───────────────────────────────────────────────────────────────── */

let figure: Promise<Figure> | null = null;
let relief: Promise<Blob> | null = null;

/** Se descomprime una vez y vale para toda la vida de la app. */
export function loadFigure(): Promise<Figure> {
  figure ??= fetchPacked(binUrl)
    .then(decodeFigure)
    .catch((e) => {
      figure = null;
      throw e;
    });
  return figure;
}

/**
 * Los tres planos de la textura: relieve en horizontal, en vertical y sombra.
 *
 * Se guarda el archivo y no la imagen abierta: cien veces menos memoria, y
 * solo hace falta otra vez si el móvil tira el contexto gráfico.
 */
export async function loadRelief(fig: Figure): Promise<ImageBitmap[]> {
  relief ??= fetch(reliefUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`No se ha podido leer ${reliefUrl}`);
      return r.blob();
    })
    .catch((e) => {
      relief = null;
      throw e;
    });
  const blob = await relief;
  const { width: w, height: h } = fig;
  return Promise.all(
    [0, 1, 2].map((k) =>
      createImageBitmap(blob, 0, k * h, w, h, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
    ),
  );
}
