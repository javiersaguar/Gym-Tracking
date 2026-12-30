import { SKINS } from './bodyPaint';
import type { RGB } from './bodyRenderer';
import type { Finish, Gear } from './gear';
import { headSplit } from './heads';
import type { MoveFigure } from './moveFigure';
import { LENS, type MoveLook, type View } from './moveRenderer';
import { MOVES, type Move } from './moves';
import { add, rotate, scale, type Joints, type Rig } from './rig';
import { CATALOG_IDS, makeExercise, type CatalogId } from './routine';
import type { ThemeName } from './theme';
import type { Vec3 } from './body3d';

/* ────────────────────────────────────────────────────────────────────────────
 * Encuadre, color y ritmo de una miniatura
 * ──────────────────────────────────────────────────────────────────────── */

/** Lo que abulta el cuerpo alrededor de cada articulación. */
const GIRTH: Partial<Record<keyof Joints, number>> = {
  coronilla: 10,
  cabeza: 95,
  hombro: 80,
  codo: 50,
  puno: 55,
  cadera: 130,
  rodilla: 70,
  tobillo: 60,
  dedos: 62,
};

/** Las puntas de una pieza. */
function corners(g: Gear): Vec3[] {
  const put = (p: Vec3) => add(g.at, rotate(g.turn, p));
  if (g.shape.kind === 'rod') return [g.at, put([0, 0, g.stretch[2]])];
  const half: Vec3 =
    g.shape.kind === 'box'
      ? (g.shape.size.map((x) => x / 2) as Vec3)
      : [g.shape.radius * 0.8, g.shape.radius * 0.8, g.shape.width / 2];
  return [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => put([x * half[0], y * half[1], z * half[2]]))));
}

/**
 * La cámara no se mueve durante el ejercicio, así que tiene que caber el
 * recorrido entero. Los postes y los cables pueden salirse.
 */
export function framing(move: Move, rig: Rig, aspect: number, turn = 0): View {
  const yaw = ((move.view[0] + turn) * Math.PI) / 180;
  const pitch = (move.view[1] * Math.PI) / 180;
  const [c, s, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const right: Vec3 = [c, -s, 0];
  const up: Vec3 = [s * sp, c * sp, cp];
  const near: Vec3 = [-s * cp, -c * cp, sp];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const spots: { x: number; y: number; z: number; r: number }[] = [];
  const see = (p: Vec3, r: number) => spots.push({ x: dot(p, right), y: dot(p, up), z: dot(p, near), r });
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const posed = rig.solve(move.pose(t));
    for (const side of posed.joints) {
      for (const [name, r] of Object.entries(GIRTH)) see(side[name as keyof Joints], r);
    }
    for (const g of move.gear(t, posed)) if (!g.loose) for (const p of corners(g)) see(p, 12);
  }

  const halfY = LENS;
  const halfX = LENS * aspect;
  let [cx, cy, distance] = [0, 0, 4000];
  for (let i = 0; i < 12; i++) {
    // A esta distancia, por dónde asoma cada punto; se centra y se ajusta.
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of spots) {
      const d = distance - p.z;
      x0 = Math.min(x0, (p.x - p.r - cx) / d);
      x1 = Math.max(x1, (p.x + p.r - cx) / d);
      y0 = Math.min(y0, (p.y - p.r - cy) / d);
      y1 = Math.max(y1, (p.y + p.r - cy) / d);
    }
    cx += ((x0 + x1) / 2) * distance;
    cy += ((y0 + y1) / 2) * distance;
    distance *= Math.max((x1 - x0) / 2 / halfX, (y1 - y0) / 2 / halfY) * 0.6 + 0.4;
  }
  return { yaw, pitch, target: add(scale(right, cx), scale(up, cy)), distance: distance * 1.05, aspect };
}

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const blend = (a: RGB, b: RGB, t: number): RGB => a.map((x, i) => x + ((b[i] as number) - x) * t) as RGB;

const TONES: Record<ThemeName, { body: string; skin: string; work: string; gear: Record<Finish, string>; shadow: number }> = {
  claro: {
    body: '#C9C6BF',
    skin: '#D6D3CC',
    work: '#2B5AC0',
    gear: { acero: '#8F9094', cojin: '#4A4B50', disco: '#33343A', cable: '#7C7D82' },
    shadow: 0.1,
  },
  oscuro: {
    body: '#6A6966',
    skin: '#757470',
    work: '#6E98F2',
    gear: { acero: '#7F8188', cojin: '#3E3F45', disco: '#2F3036', cable: '#8A8B91' },
    shadow: 0.34,
  },
};

/** Cuánto trabaja cada porción, de 0 a 1 respecto a la que más. */
function effort(id: string): Record<string, number> {
  if (!CATALOG_IDS.includes(id as CatalogId)) return {};
  const all: Record<string, number> = {};
  for (const { muscle, share } of makeExercise(id, 1).muscles) {
    for (const [head, part] of Object.entries(headSplit(id, muscle).shares)) all[head] = part * share;
  }
  const most = Math.max(...Object.values(all));
  return Object.fromEntries(Object.entries(all).map(([head, x]) => [head, x / most]));
}

/** Músculo que trabaja, en azul: cuanto más trabaja, más azul. El resto, gris. */
export function lookOf(id: string, fig: MoveFigure, theme: ThemeName): MoveLook {
  const tone = TONES[theme];
  const share = effort(id);
  const body = rgb(tone.body);
  const work = rgb(tone.work);
  const skin = rgb(tone.skin);
  const figure = fig.mats.map((head) => {
    const x = share[head] ?? 0;
    return x < 0.05 ? body : blend(body, work, 0.12 + 0.88 * x ** 0.6);
  });
  return {
    figure: [...figure, body, skin],
    idle: MOVES[id]?.solo ? [...fig.mats.map(() => body), body, skin] : null,
    gear: Object.fromEntries(Object.entries(tone.gear).map(([k, v]) => [k, rgb(v)])) as Record<Finish, RGB>,
    light: { ...SKINS[theme].light, tendon: skin },
    shadow: tone.shadow,
  };
}
