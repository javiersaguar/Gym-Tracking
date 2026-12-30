import type { Vec3 } from './body3d';

/* ────────────────────────────────────────────────────────────────────────────
 * El esqueleto
 *
 * Una postura se describe como la describiría un entrenador: dónde está la
 * cadera, cuánto se inclina el tronco, dónde agarran las manos y dónde pisan
 * los pies. De los codos y las rodillas solo se dice hacia dónde apuntan; el
 * resto sale solo, porque los huesos no estiran.
 *
 * Todo se calcula para el lado derecho. El izquierdo es el mismo cuerpo
 * reflejado: se reflejan sus objetivos, se resuelve igual y se vuelve a
 * reflejar al dibujar.
 *
 * Milímetros. `x` hacia la izquierda del cuerpo, `y` hacia la espalda y `z`
 * hacia arriba, con el suelo en cero.
 * ──────────────────────────────────────────────────────────────────────── */

/** Giro como cuaternión: `x, y, z, w`. */
export type Turn = [number, number, number, number];

export const BONES = [
  'pelvis',
  'lumbar',
  'torax',
  'cuello',
  'cabeza',
  'escapula',
  'brazoAlto',
  'brazo',
  'antebrazo',
  'muneca',
  'mano',
  'femur',
  'tibia',
  'pie',
  'dedos',
] as const;
export type Bone = (typeof BONES)[number];

type JointName =
  | 'pelvis'
  | 'lumbar'
  | 'torax'
  | 'cuello'
  | 'cabeza'
  | 'escapula'
  | 'hombro'
  | 'codo'
  | 'muneca'
  | 'cadera'
  | 'rodilla'
  | 'tobillo'
  | 'dedos';

/** Articulaciones y agarre de la figura en reposo, lado derecho. */
export type Skeleton = {
  joints: Record<JointName, Vec3>;
  /** Centro del puño y hacia dónde queda el pulgar. */
  grip: { at: Vec3; axis: Vec3 };
  /** Altura de la planta del pie. */
  floor: number;
};

/* Un brazo o una pierna se colocan de dos maneras: diciendo dónde acaban, que
   es lo natural cuando se agarra o se pisa algo fijo, o diciendo hacia dónde va
   cada hueso, que es lo natural cuando solo se mueve una articulación. */

export type Hand = {
  /** Dirección del mango, hacia el lado del pulgar. */
  bar: Vec3;
} & (
  | {
      /** Centro del agarre. */
      at: Vec3;
      /** Hacia dónde apunta el codo. */
      elbow: Vec3;
    }
  | { upper: Vec3; fore: Vec3 }
);

export type Foot = {
  /** Grados que baja la punta. */
  pitch?: number;
  /** Grados que se abre hacia fuera. */
  out?: number;
  /** Grados que se doblan los dedos hacia arriba. */
  toes?: number;
} & (
  | {
      /** Punto de la planta que queda bajo el tobillo. */
      at: Vec3;
      /** Hacia dónde apunta la rodilla. */
      knee?: Vec3;
    }
  | { thigh: Vec3; shin: Vec3 }
);

export type Pose = {
  /** Punto medio entre las dos cabezas del fémur. */
  hips: Vec3;
  /** Grados que se inclina la pelvis hacia delante. */
  lean: number;
  /** Grados que se dobla hacia delante cada tramo: lumbar, dorsal, cuello y cabeza. */
  curl?: [number, number, number, number];
  /** Derecha e izquierda. */
  hands: [Hand, Hand];
  feet: [Foot, Foot];
};

/** Dónde ha quedado cada articulación. */
export type Joints = Record<JointName | 'puno' | 'planta' | 'coronilla', Vec3>;

export type Posed = {
  /** Ocho números por hueso, primero los del lado derecho y luego los del izquierdo. */
  bones: Float32Array;
  joints: [Joints, Joints];
  /** Giro del tronco, para lo que va apoyado en él. */
  trunk: Turn;
};

/* ── Cuentas ─────────────────────────────────────────────────────────────── */

export const RAD = Math.PI / 180;
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** Lo que tiene `a` de perpendicular a la dirección `n`. */
const across = (a: Vec3, n: Vec3): Vec3 => sub(a, scale(n, dot(a, n)));
const mirror = (a: Vec3): Vec3 => [-a[0], a[1], a[2]];
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export const STILL: Turn = [0, 0, 0, 1];
export const times = (a: Turn, b: Turn): Turn => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const back = (q: Turn): Turn => [-q[0], -q[1], -q[2], q[3]];
/** Giro de `degrees` grados alrededor de un eje. */
export function spin(axis: Vec3, degrees: number): Turn {
  const a = unit(axis);
  const s = Math.sin((degrees * RAD) / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos((degrees * RAD) / 2)];
}
export function rotate(q: Turn, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}
/** Lo que se inclina hacia delante: la cabeza va hacia `-y`. */
export const forward = (degrees: number): Turn => spin([1, 0, 0], degrees);

/** El giro que lleva la dirección `a0` a `a1` y, de paso, `b0` lo más cerca posible de `b1`. */
export function align(a0: Vec3, b0: Vec3, a1: Vec3, b1: Vec3): Turn {
  const frame = (a: Vec3, b: Vec3): [Vec3, Vec3, Vec3] => {
    const x = unit(a);
    const z = unit(cross(x, b));
    return [x, cross(z, x), z];
  };
  const from = frame(a0, b0);
  const to = frame(a1, b1);
  // R = to · fromᵀ
  const m = (i: number, j: number) => {
    let s = 0;
    for (let k = 0; k < 3; k++) s += ((to[k] as Vec3)[i] as number) * ((from[k] as Vec3)[j] as number);
    return s;
  };
  const trace = m(0, 0) + m(1, 1) + m(2, 2);
  let q: Turn;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4];
  } else if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) {
    const s = 2 * Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2));
    q = [s / 4, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s];
  } else if (m(1, 1) > m(2, 2)) {
    const s = 2 * Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2));
    q = [(m(0, 1) + m(1, 0)) / s, s / 4, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1));
    q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, s / 4, (m(1, 0) - m(0, 1)) / s];
  }
  return q[3] < 0 ? (q.map((x) => -x) as Turn) : q;
}

/** El giro más corto entre dos direcciones, sin torsión. */
function swing(a: Vec3, b: Vec3): Turn {
  const c = cross(a, b);
  const w = 1 + dot(a, b);
  if (w < 1e-6) return spin([1, 0, 0], 180);
  const l = Math.hypot(c[0], c[1], c[2], w);
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
}

/* ── Miembros ────────────────────────────────────────────────────────────── */

type Limb = { mid: Vec3; tip: Vec3; upper: Vec3; lower: Vec3; hinge: Vec3 };

/** Dos huesos entre dos puntos. `pole` es hacia dónde sale la articulación del medio. */
function reach(root: Vec3, tip: Vec3, pole: Vec3, l1: number, l2: number, sense: 1 | -1): Limb {
  const way = sub(tip, root);
  const dir = unit(way);
  // Nunca del todo recto: el codo bloqueado no tiene hacia dónde doblarse.
  const d = clamp(length(way), Math.abs(l1 - l2) + 1, (l1 + l2) * 0.9992);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const side = unit(across(pole, dir));
  const mid = add(root, add(scale(dir, along), scale(side, Math.sqrt(Math.max(0, l1 * l1 - along * along)))));
  const end = add(root, scale(dir, d));
  return {
    mid,
    tip: end,
    upper: unit(sub(mid, root)),
    lower: unit(sub(end, mid)),
    hinge: scale(unit(cross(dir, side)), sense),
  };
}

/** Los mismos dos huesos cuando ya se sabe hacia dónde va cada uno. */
function lay(root: Vec3, a: Vec3, b: Vec3, spare: Vec3, l1: number, l2: number, sense: 1 | -1): Limb {
  const upper = unit(a);
  const lower = unit(b);
  const mid = add(root, scale(upper, l1));
  const bend = scale(cross(upper, lower), -sense);
  /* Casi recto no se sabe por dónde dobla, así que se dice; y se dice poco a
     poco, para que el brazo no gire de golpe al estirarse. */
  const hinge = unit(add(bend, scale(spare, Math.max(0, 0.5 - length(bend)))));
  return { mid, tip: add(mid, scale(lower, l2)), upper, lower, hinge };
}

export type Rig = ReturnType<typeof createRig>;

export function createRig(sk: Skeleton) {
  const J = sk.joints;
  const upperArm = sub(J.codo, J.hombro);
  const foreArm = sub(J.muneca, J.codo);
  const thigh = sub(J.rodilla, J.cadera);
  const shin = sub(J.tobillo, J.rodilla);
  const [u0, f0, t0, s0] = [unit(upperArm), unit(foreArm), unit(thigh), unit(shin)];
  /* El codo dobla alrededor de la línea que une sus dos huesecillos, que está
     un poco girada respecto al cuerpo. */
  const elbowAxis = unit([-0.99, 0.11, 0.09]);
  const kneeAxis: Vec3 = [-1, 0, 0];
  const grip = unit(sk.grip.axis);
  const toGrip = sub(sk.grip.at, J.muneca);
  const heel = J.tobillo[2] - sk.floor;

  /** Cuánto acompaña el hombro al brazo: sube al levantarlo y se adelanta al estirarlo. */
  function girdle(trunk: Turn, arm: Vec3): Turn {
    const d = rotate(back(trunk), arm);
    const raise = Math.acos(clamp(-d[2], -1, 1)) / RAD;
    const up = clamp((raise - 25) / 155, 0, 1);
    const front = clamp(-d[1], -1, 1) * 15;
    return times(trunk, times(spin([0, 0, 1], front), spin([0, 1, 0], up * (2 - up) * 30)));
  }

  return {
    solve(pose: Pose): Posed {
      const bones = new Float32Array(BONES.length * 16);
      const joints: Joints[] = [];
      const curl = pose.curl ?? [0, 0, 0, 0];
      const chain: [Bone, JointName][] = [
        ['pelvis', 'pelvis'],
        ['lumbar', 'lumbar'],
        ['torax', 'torax'],
        ['cuello', 'cuello'],
        ['cabeza', 'cabeza'],
      ];
      const turns: Turn[] = [];
      const spots: Vec3[] = [];
      chain.forEach(([, joint], i) => {
        const before = turns[i - 1];
        turns.push(before ? times(before, forward(curl[i - 1] as number)) : forward(pose.lean));
        spots.push(
          before
            ? add(spots[i - 1] as Vec3, rotate(before, sub(J[joint], J[(chain[i - 1] as [Bone, JointName])[1]])))
            : pose.hips,
        );
      });
      const trunk = turns[2] as Turn;

      for (const half of [0, 1] as const) {
        const own = (v: Vec3): Vec3 => (half ? mirror(v) : v);
        const at: Partial<Joints> = {};
        const put = (bone: Bone, q: Turn, rest: Vec3, now: Vec3) => {
          const t = sub(now, rotate(q, rest));
          const o = (half * BONES.length + BONES.indexOf(bone)) * 8;
          bones.set(q, o);
          // Parte dual: medio cuaternión con el desplazamiento.
          bones.set(times([t[0] / 2, t[1] / 2, t[2] / 2, 0], q), o + 4);
        };
        chain.forEach(([bone, joint], i) => {
          put(bone, turns[i] as Turn, J[joint], spots[i] as Vec3);
          at[joint] = spots[i] as Vec3;
        });

        /* Brazo. La muñeca depende de cómo quede la mano, la mano de hacia dónde
           vaya el antebrazo, y el hombro de hacia dónde vaya el brazo: se da
           una vuelta tras otra hasta que cuadran, y con seis sobra. */
        const hand = pose.hands[half];
        const bar = unit(own(hand.bar));
        const sternum = add(spots[2] as Vec3, rotate(trunk, sub(J.escapula, J.torax)));
        let scapula = trunk;
        let palm: Turn = STILL;
        let shoulder = add(sternum, rotate(scapula, sub(J.hombro, J.escapula)));
        const place = (): Limb =>
          'at' in hand
            ? reach(shoulder, sub(own(hand.at), rotate(palm, toGrip)), own(hand.elbow), length(upperArm), length(foreArm), -1)
            : lay(shoulder, own(hand.upper), own(hand.fore), [-1, 0, 0], length(upperArm), length(foreArm), -1);
        let arm = place();
        for (let i = 0; i < 6; i++) {
          palm = align(grip, f0, bar, arm.lower);
          scapula = girdle(trunk, arm.upper);
          shoulder = add(sternum, rotate(scapula, sub(J.hombro, J.escapula)));
          arm = place();
        }
        palm = align(grip, f0, bar, arm.lower);
        const upper = align(u0, elbowAxis, arm.upper, arm.hinge);
        const lower = align(f0, elbowAxis, arm.lower, arm.hinge);
        /* La palma gira con el antebrazo desde mirar al frente hasta mirar
           atrás, siempre por dentro: el radio no da la vuelta por el otro lado. */
        const from = unit(across(rotate(lower, grip), arm.lower));
        const to = unit(across(bar, arm.lower));
        const roll = Math.atan2(-dot(cross(from, to), arm.lower), dot(from, to)) / RAD;
        const pronate = clamp(roll < -100 ? 176 : roll, -40, 176);
        put('escapula', scapula, J.escapula, sternum);
        put('brazoAlto', times(scapula, swing(u0, rotate(back(scapula), arm.upper))), J.hombro, shoulder);
        put('brazo', upper, J.hombro, shoulder);
        put('antebrazo', lower, J.codo, arm.mid);
        put('muneca', times(spin(arm.lower, -pronate), lower), J.codo, arm.mid);
        put('mano', palm, J.muneca, arm.tip);

        const foot = pose.feet[half];
        const sole = times(spin([0, 0, 1], -(foot.out ?? 0)), forward(foot.pitch ?? 0));
        const hip = add(pose.hips, rotate(turns[0] as Turn, sub(J.cadera, J.pelvis)));
        const leg =
          'at' in foot
            ? reach(hip, add(own(foot.at), rotate(sole, [0, 0, heel])), own(foot.knee ?? [0, -1, 0]), length(thigh), length(shin), 1)
            : lay(hip, own(foot.thigh), own(foot.shin), kneeAxis, length(thigh), length(shin), 1);
        put('femur', align(t0, kneeAxis, leg.upper, leg.hinge), J.cadera, hip);
        put('tibia', align(s0, kneeAxis, leg.lower, leg.hinge), J.rodilla, leg.mid);
        put('pie', sole, J.tobillo, leg.tip);
        const ball = add(leg.tip, rotate(sole, sub(J.dedos, J.tobillo)));
        put('dedos', times(sole, forward(-(foot.toes ?? 0))), J.dedos, ball);

        const here: Joints = {
          ...(at as Joints),
          escapula: sternum,
          hombro: shoulder,
          codo: arm.mid,
          muneca: arm.tip,
          puno: add(arm.tip, rotate(palm, toGrip)),
          cadera: hip,
          rodilla: leg.mid,
          tobillo: leg.tip,
          dedos: ball,
          planta: sub(leg.tip, rotate(sole, [0, 0, heel])),
          coronilla: add(spots[4] as Vec3, rotate(turns[4] as Turn, [0, -12, 168])),
        };
        joints.push(Object.fromEntries(Object.entries(here).map(([k, v]) => [k, own(v)])) as Joints);
      }
      return { bones, joints: joints as [Joints, Joints], trunk };
    },
  };
}
