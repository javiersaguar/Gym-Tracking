import url from '../assets/gestos.bin?url';
import { smoothNormals, type Run, type Vec3 } from './body3d';
import { fetchPacked, reader } from './packed';
import type { Skeleton } from './rig';

/* ────────────────────────────────────────────────────────────────────────────
 * La figura que hace los ejercicios
 *
 * El mismo cuerpo que el del mapa muscular, más ligero y con las manos cerradas
 * alrededor de un mango, porque en casi todos los ejercicios se agarra algo.
 * Cada vértice sabe qué huesos tiran de él y cuánto. También sale de
 * BodyParts3D (© The Database Center for Life Science, CC BY 4.0).
 * ──────────────────────────────────────────────────────────────────────── */

type Header = Skeleton & {
  v: number;
  t: number;
  lo: Vec3;
  step: number;
  mats: string[];
  other: number;
  skin: number;
  bones: string[];
};

export type MoveFigure = {
  mats: string[];
  other: number;
  skin: number;
  skeleton: Skeleton;
  /** Posición y normal, seis números por vértice. */
  shape: Float32Array;
  /** Cuatro huesos, cuatro pesos, material, tendón y sombra: once bytes y uno de relleno. */
  look: Uint8Array;
  indices: Uint32Array;
  runs: Run[];
};

export const LOOK_STRIDE = 12;

export function decodeMoveFigure(raw: ArrayBuffer): MoveFigure {
  const file = reader(raw);
  const head = file.head as Header;
  const { v, t, lo, step } = head;
  const grid = new Uint16Array(v * 3);
  for (let k = 0; k < 3; k++) file.running(v, (i, x) => (grid[i * 3 + k] = x));
  const indices = file.triangles(t);

  const look = new Uint8Array(v * LOOK_STRIDE);
  const mat = file.bytes(v);
  mat.forEach((x, i) => (look[i * LOOK_STRIDE + 8] = x));
  // De 0 a 63 en el archivo; de 0 a 252 para la tarjeta gráfica.
  file.small(v, (i, x) => (look[i * LOOK_STRIDE + 9] = x * 4));
  file.small(v, (i, x) => (look[i * LOOK_STRIDE + 10] = x * 4));
  for (let k = 0; k < 4; k++) file.bytes(v).forEach((x, i) => (look[i * LOOK_STRIDE + k] = x));
  const rest = new Uint8Array(v).fill(63);
  for (let k = 1; k < 4; k++) {
    file.small(v, (i, x) => {
      look[i * LOOK_STRIDE + 4 + k] = x * 4;
      rest[i] = (rest[i] as number) - x;
    });
  }
  rest.forEach((x, i) => (look[i * LOOK_STRIDE + 4] = x * 4));

  const points = new Float32Array(v * 3);
  for (let i = 0; i < v * 3; i++) points[i] = (lo[i % 3] as number) + (grid[i] as number) * step;
  const normals = smoothNormals(grid, points, indices, mat);
  const shape = new Float32Array(v * 6);
  for (let i = 0; i < v; i++) {
    shape.set(points.subarray(i * 3, i * 3 + 3), i * 6);
    shape.set(normals.subarray(i * 3, i * 3 + 3), i * 6 + 3);
  }

  const runs: Run[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const id = mat[indices[i] as number] as number;
    const last = runs[runs.length - 1];
    if (last?.mat === id) last.count += 3;
    else runs.push({ mat: id, from: i, count: 3 });
  }
  return {
    mats: head.mats,
    other: head.other,
    skin: head.skin,
    skeleton: { joints: head.joints, grip: head.grip, floor: head.floor },
    shape,
    look,
    indices,
    runs,
  };
}

export const loadMoveFigure = (): Promise<MoveFigure> => fetchPacked(url).then(decodeMoveFigure);
