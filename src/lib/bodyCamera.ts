import { AXIS, TALL, boxOf, facing, type Figure, type Vec3 } from './body3d';
import { HALF, type Camera } from './bodyRenderer';
import type { Muscle } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * La cámara de la figura
 *
 * Solo cuentas, sin estado y sin navegador: dónde cae un punto en la pantalla,
 * qué rayo sale de un dedo, hasta dónde se puede mover la vista y desde dónde
 * se ve entero un grupo. Lo que se mueve, y cuándo, está en `bodyStage`.
 * ──────────────────────────────────────────────────────────────────────── */

/** Distancias de cámara, en milímetros: el cuerpo entero y lo más cerca. */
export const FAR = 4150;
export const NEAR = 640;

/** Vista de partida: de frente y entera. */
export const HOME = { yaw: 0, distance: FAR, target: AXIS } as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Derecha de la pantalla y dirección hacia quien mira, en ejes del cuerpo. */
export function screenAxes(yaw: number): { right: Vec3; toward: Vec3 } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { right: [c, -s, 0], toward: [-s, -c, 0] };
}

/** Dónde se ve un punto del cuerpo: -1 a 1 en los dos ejes, y hacia arriba. */
export function screenOf(camera: Camera, p: Vec3): { x: number; y: number } {
  const { right, toward } = screenAxes(camera.yaw);
  const d: Vec3 = [p[0] - camera.target[0], p[1] - camera.target[1], p[2] - camera.target[2]];
  const depth = camera.distance - (d[0] * toward[0] + d[1] * toward[1]);
  return {
    x: (d[0] * right[0] + d[1] * right[1]) / (depth * HALF * camera.aspect),
    y: d[2] / (depth * HALF),
  };
}

/** Rayo que sale del ojo y pasa por un punto de la pantalla. */
export function rayAt(camera: Camera, x: number, y: number): { from: Vec3; dir: Vec3 } {
  const { right, toward } = screenAxes(camera.yaw);
  const u = x * HALF * camera.aspect;
  const from = camera.target.map((t, k) => t + (toward[k] as number) * camera.distance) as Vec3;
  const dir: Vec3 = [right[0] * u - toward[0], right[1] * u - toward[1], y * HALF];
  return { from, dir };
}

/**
 * El blanco más cercano que no pierde la figura de vista.
 *
 * Con el cuerpo entero en pantalla no queda sitio al que ir y el blanco es el
 * eje; según se acerca la cámara, se va soltando.
 */
export function within(target: Vec3, distance: number, aspect: number): Vec3 {
  const high = distance * HALF;
  const reach = Math.max(0, 330 - high * aspect * 0.8);
  const dx = target[0] - AXIS[0];
  const dy = target[1] - AXIS[1];
  const far = Math.hypot(dx, dy);
  const k = far > reach ? reach / far : 1;
  const room = Math.max(0, TALL / 2 - high * 0.9);
  return [AXIS[0] + dx * k, AXIS[1] + dy * k, clamp(target[2], AXIS[2] - room, AXIS[2] + room)];
}

/**
 * Grupos que se miran de un lado solo. Para que quepan los dos brazos hay que
 * alejarse el doble, y entonces no se distingue una cabeza de otra.
 */
const ONE_SIDE: readonly Muscle[] = ['hombro', 'biceps', 'triceps'];

/** Vista en la que un grupo llena el visor. */
export function frame(fig: Figure, muscle: Muscle, aspect: number): Omit<Camera, 'aspect'> {
  const { yaw, side } = facing(fig, muscle);
  const box = boxOf(fig, muscle);
  if (!box) return { ...HOME, yaw };
  const { right, toward } = screenAxes(yaw);

  const fit = (sides: number[]) => {
    let u0 = Infinity;
    let u1 = -Infinity;
    let depth = -Infinity;
    const middle: Vec3 = [
      sides.reduce((a, s) => a + (s * (box.min[0] + box.max[0])) / 2, 0) / sides.length,
      (box.min[1] + box.max[1]) / 2,
      (box.min[2] + box.max[2]) / 2,
    ];
    for (const s of sides) {
      for (const x of [box.min[0], box.max[0]]) {
        for (const y of [box.min[1], box.max[1]]) {
          const dx = x * s - middle[0];
          const dy = y - middle[1];
          const u = dx * right[0] + dy * right[1];
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          depth = Math.max(depth, dx * toward[0] + dy * toward[1]);
        }
      }
    }
    const wide = Math.max(-u0, u1) / aspect;
    const tall = (box.max[2] - box.min[2]) / 2;
    return { target: middle, distance: (Math.max(wide, tall) * 1.14) / HALF + depth };
  };

  // La caja es de la mitad derecha, la de `x` negativa.
  const chosen = fit(ONE_SIDE.includes(muscle) ? [-side] : [1, -1]);
  const distance = clamp(chosen.distance, NEAR, FAR);
  return { yaw, distance, target: within(chosen.target, distance, aspect) };
}

/* ── Muelles ─────────────────────────────────────────────────────────────── */

/** Un valor que persigue a otro. Sin meta, está quieto donde lo hayan dejado. */
export type Chase = { x: number; v: number; goal: number | null; response: number };

export const chase = (x: number): Chase => ({ x, v: 0, goal: null, response: 0.5 });

/**
 * Avanza un muelle sin rebote `dt` segundos, y dice si sigue en marcha.
 *
 * Es la solución exacta y no una suma de pasitos, así que da lo mismo a 60 que
 * a 120 fotogramas por segundo, y un tirón no lo desboca.
 */
export function settle(s: Chase, dt: number, still: number): boolean {
  if (s.goal == null) return false;
  const w = (2 * Math.PI) / s.response;
  const a = s.x - s.goal;
  const b = s.v + w * a;
  const e = Math.exp(-w * dt);
  s.x = s.goal + (a + b * dt) * e;
  s.v = (b - w * (a + b * dt)) * e;
  if (Math.abs(s.x - s.goal) > still || Math.abs(s.v) > still * 8) return true;
  s.x = s.goal;
  s.v = 0;
  s.goal = null;
  return false;
}

/** Lo que tarda en apagarse el impulso de un dedo, en segundos. */
const GLIDE = 0.3;

/**
 * Deja que algo siga con el impulso que traía. Es el mismo muelle: con esta
 * meta y esta respuesta, lo que sale es una frenada exponencial limpia.
 */
export function glide(s: Chase, velocity: number, limit: (goal: number) => number = (g) => g): void {
  s.v = velocity;
  s.goal = limit(s.x + velocity * GLIDE);
  s.response = 2 * Math.PI * GLIDE;
}

/** El mismo ángulo, contado desde la vuelta más cercana. */
export function nearestTurn(from: number, to: number): number {
  const turn = 2 * Math.PI;
  return to + Math.round((from - to) / turn) * turn;
}
