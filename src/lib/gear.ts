import { STILL, add, align, scale, sub, type Turn } from './rig';
import type { Vec3 } from './body3d';

/* ────────────────────────────────────────────────────────────────────────────
 * El material del gimnasio
 *
 * Barras, cojines, discos y cables: con cuatro formas sale cualquier máquina.
 * Solo se pone lo que hace falta para reconocerla; una prensa con todos sus
 * tornillos no se entiende mejor en un recuadro de dos dedos.
 * ──────────────────────────────────────────────────────────────────────── */

export type Finish = 'acero' | 'cojin' | 'disco' | 'cable';

export type Gear = {
  /** Las medidas identifican la pieza: dos iguales comparten malla. */
  shape: { kind: 'rod' } | { kind: 'box'; size: Vec3; round: number } | { kind: 'disc'; radius: number; width: number };
  at: Vec3;
  turn: Turn;
  /** Estira la malla. Solo lo usan los tubos, que cambian de largo al moverse. */
  stretch: Vec3;
  finish: Finish;
  /** Se puede salir del recuadro: el cable de una polea alta, el poste de una máquina. */
  loose: boolean;
};

const UP: Vec3 = [0, 0, 1];
const SIDE: Vec3 = [1, 0, 0];

/** Tubo recto entre dos puntos. */
export function rod(from: Vec3, to: Vec3, radius: number, finish: Finish = 'acero', loose = false): Gear {
  const way = sub(to, from);
  const helper: Vec3 = Math.abs(way[0]) > 0.9 * Math.hypot(...way) ? UP : SIDE;
  return {
    shape: { kind: 'rod' },
    at: from,
    turn: align(UP, SIDE, way, helper),
    stretch: [radius, radius, Math.hypot(...way)],
    finish,
    loose,
  };
}

/** Cable de una polea. */
export const cable = (from: Vec3, to: Vec3, loose = true): Gear => rod(from, to, 4.5, 'cable', loose);

/** Bloque de cantos redondos, centrado en `at`. */
export function box(at: Vec3, size: Vec3, turn: Turn = STILL, finish: Finish = 'cojin', round = 22, loose = false): Gear {
  return { shape: { kind: 'box', size, round: Math.min(round, ...size.map((x) => x / 2)) }, at, turn, stretch: [1, 1, 1], finish, loose };
}

/** Disco o rodillo, centrado en `at` y con el eje en la dirección `axis`. */
export function disc(at: Vec3, axis: Vec3, radius: number, width: number, finish: Finish = 'disco'): Gear {
  const helper: Vec3 = Math.abs(axis[0]) > 0.9 * Math.hypot(...axis) ? UP : SIDE;
  return { shape: { kind: 'disc', radius, width }, at, turn: align(UP, SIDE, axis, helper), stretch: [1, 1, 1], finish, loose: false };
}

/** Barra recta con discos en las puntas. */
export function barbell(center: Vec3, axis: Vec3, half: number, plates: [radius: number, width: number][], radius = 14): Gear[] {
  const out: Gear[] = [rod(add(center, scale(axis, -half)), add(center, scale(axis, half)), radius)];
  let from = half - 60;
  for (const [r, w] of plates) {
    from -= w / 2;
    for (const side of [1, -1]) out.push(disc(add(center, scale(axis, side * from)), axis, r, w));
    from -= w / 2 + 3;
  }
  return out;
}

/* ── Mallas ──────────────────────────────────────────────────────────────── */

/** Posición y normal por vértice, seis números, y triángulos. */
export type Mesh = { vertices: number[]; indices: number[] };

/** Gira un perfil alrededor del eje vertical. Cada punto: radio, altura y normal. */
function lathe(profile: [number, number, number, number][], around: number): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= around; j++) {
    const a = (j / around) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const [r, z, nr, nz] of profile) vertices.push(r * c, r * s, z, nr * c, nr * s, nz);
  }
  const n = profile.length;
  for (let j = 0; j < around; j++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i;
      indices.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
    }
  }
  return { vertices, indices };
}

const CORNER = 4;

export function meshOf(shape: Gear['shape']): Mesh {
  if (shape.kind === 'rod') {
    return lathe(
      [
        [0, 0, 0, -1],
        [1, 0, 0, -1],
        [1, 0, 1, 0],
        [1, 1, 1, 0],
        [1, 1, 0, 1],
        [0, 1, 0, 1],
      ],
      18,
    );
  }
  if (shape.kind === 'disc') {
    const { radius, width } = shape;
    const e = Math.min(radius * 0.4, width / 2, 18);
    const profile: [number, number, number, number][] = [[0, -width / 2, 0, -1]];
    for (const end of [-1, 1]) {
      for (let k = 0; k <= CORNER; k++) {
        const a = ((end < 0 ? k : CORNER - k) / CORNER) * (Math.PI / 2);
        const [c, s] = [Math.cos(a), Math.sin(a)];
        profile.push([radius - e + e * s, end * (width / 2 - e + e * c), s, end * c]);
      }
    }
    profile.push([0, width / 2, 0, 1]);
    return lathe(profile, 36);
  }

  // Una esfera partida en ocho trozos que se llevan a las esquinas.
  const { size, round: r } = shape;
  const h = size.map((x) => x / 2 - r) as Vec3;
  const vertices: number[] = [];
  const indices: number[] = [];
  const around = 4 * (CORNER + 1);
  const rows = 2 * (CORNER + 1);
  for (let i = 0; i < rows; i++) {
    const top = i > CORNER;
    const lat = ((top ? i - CORNER - 1 : i - CORNER) / CORNER) * (Math.PI / 2);
    for (let j = 0; j < around; j++) {
      const quarter = Math.floor(j / (CORNER + 1));
      const lon = ((quarter + (j % (CORNER + 1)) / CORNER) * Math.PI) / 2;
      const n: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
      const sx = quarter === 0 || quarter === 3 ? 1 : -1;
      const sy = quarter < 2 ? 1 : -1;
      vertices.push(sx * h[0] + r * n[0], sy * h[1] + r * n[1], (top ? 1 : -1) * h[2] + r * n[2], ...n);
    }
  }
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      indices.push(a, b, b + around, a, b + around, a + around);
    }
  }
  // Las dos tapas: en los polos cada cuarto se queda en su esquina.
  const cap = (row: number, up: boolean) => {
    const c = [0, 1, 2, 3].map((q) => row * around + q * (CORNER + 1));
    const [a, b, d, e] = c as [number, number, number, number];
    if (up) indices.push(a, b, d, a, d, e);
    else indices.push(a, d, b, a, e, d);
  };
  cap(0, false);
  cap(rows - 1, true);
  return { vertices, indices };
}
