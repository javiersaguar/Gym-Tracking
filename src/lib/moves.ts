import type { Vec3 } from './body3d';
import { barbell, box, cable, disc, rod, type Gear } from './gear';
import { add, forward, mix, rotate, scale, spin, sub, times, unit, type Foot, type Hand, type Pose, type Posed } from './rig';

/* ────────────────────────────────────────────────────────────────────────────
 * Cómo se hace cada ejercicio
 *
 * Cada uno es una función: se le da un punto del recorrido —0 con el músculo
 * estirado, 1 con el músculo encogido— y dice la postura y dónde está el
 * material. No hay fotogramas guardados: el movimiento sale igual de fluido a
 * cualquier velocidad y no ocupa nada.
 *
 * Milímetros, con el suelo en cero. `x` negativa es la derecha del cuerpo, `y`
 * negativa es delante. Lo que va simétrico se escribe solo para la derecha.
 * ──────────────────────────────────────────────────────────────────────── */

export type Move = {
  pose: (t: number) => Pose;
  gear: (t: number, posed: Posed) => Gear[];
  /** Desde dónde se mira, en grados: vuelta (0 de frente, 90 por su derecha, 180 por detrás) y altura. */
  view: [yaw: number, pitch: number];
  /** El momento que mejor lo explica, para cuando está quieto. */
  still: number;
  /** Trabaja un lado; el otro acompaña y no se colorea. */
  solo?: true;
};

/* ── Ayudas ──────────────────────────────────────────────────────────────── */

const at = (a: number, b: number, t: number) => a + (b - a) * t;
const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);
const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);
const flip = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];

/** Lo mismo en el otro lado. */
function twin<T extends Hand | Foot>(one: T): T {
  return Object.fromEntries(Object.entries(one).map(([k, v]) => [k, Array.isArray(v) ? flip(v as Vec3) : v])) as T;
}
const both = <T extends Hand | Foot>(one: T): [T, T] => [one, twin(one)];
const sides = <T,>(make: (side: 1 | -1) => T): T[] => [make(-1), make(1)];

/** Un punto dicho desde la cadera: cuánto sube por el tronco y cuánto queda por detrás. */
const onTrunk = (hips: Vec3, lean: number, up: number, behind: number, x = 0): Vec3 =>
  add(hips, rotate(forward(lean), [x, behind, up]));

/** Entre los dos puños: por ahí pasa la barra. */
const between = ({ joints: [r, l] }: Posed): Vec3 => mix(r.puno, l.puno, 0.5);

/** Asiento con su pata. */
function seat(hips: Vec3, deep = 400, tilt = 0): Gear[] {
  const top = hips[2] - 108;
  const mid = hips[1] - deep / 2 + 130;
  return [
    box([0, mid, top - 34], [340, deep, 68], forward(tilt)),
    rod([0, mid + 20, 0], [0, mid + 20, top - 50], 30),
    box([0, mid + 20, 14], [420, 240, 28], undefined, 'disco', 12),
  ];
}

/** Respaldo pegado a la espalda. */
const backrest = (hips: Vec3, lean: number, long = 640, from = 40): Gear =>
  box(onTrunk(hips, lean, from + long / 2, 150), [270, 68, long], forward(lean));

/** Banco de press: asiento, respaldo y patas. */
function bench(hips: Vec3, lean: number): Gear[] {
  const head = onTrunk(hips, lean, 560, 184);
  return [
    ...(lean > -80 ? [box(add(hips, [0, -95, -126]), [270, 330, 64], forward(-10))] : [box([0, hips[1] - 60, hips[2] - 150], [270, 240, 68])]),
    backrest(hips, lean, 720, 20),
    rod([0, hips[1] - 60, 30], [0, hips[1] - 60, hips[2] - 160], 26),
    rod([0, head[1], 30], [0, head[1], head[2]], 26),
    rod([-190, hips[1] - 60, 24], [190, hips[1] - 60, 24], 22),
    rod([-190, head[1], 24], [190, head[1], 24], 22),
    rod([0, hips[1] - 60, 30], [0, head[1], 30], 22),
  ];
}

const planted = (x: number, y: number, out = 12): [Foot, Foot] => both({ at: [-x, y, 0], out, knee: [-sin(out), -cos(out), 0.15] });

/** Rodillo acolchado de lado a lado. */
const roller = (center: Vec3, width: number, radius = 52): Gear => disc(center, [1, 0, 0], radius, width, 'cojin');

/** Polea: la rueda y el cable hasta el agarre. */
const pulley = (from: Vec3, to: Vec3): Gear[] => [
  { ...disc(from, [1, 0, 0], 46, 26, 'disco'), loose: true },
  cable(from, to),
];
const tower = (x: number, y: number, high: number): Gear[] => [
  rod([x, y, 0], [x, y, high], 32, 'acero', true),
  { ...box([x, y, 16], [260, 340, 32], undefined, 'disco', 12), loose: true },
];

/** Agarre de una mano: un mango y la cinta que lo une al cable. */
function handle(joint: Vec3, axis: Vec3, pull: Vec3): Gear[] {
  const a = unit(axis);
  const ring = add(joint, scale(unit(sub(pull, joint)), 105));
  return [
    rod(add(joint, scale(a, -62)), add(joint, scale(a, 62)), 15, 'disco'),
    rod(add(joint, scale(a, 58)), ring, 6, 'cable'),
    rod(add(joint, scale(a, -58)), ring, 6, 'cable'),
    cable(ring, pull),
  ];
}

/** Multipower: la barra corre por dos guías verticales. */
function smith(center: Vec3, plates: [number, number][]): Gear[] {
  return [
    ...barbell(center, [1, 0, 0], 740, plates),
    ...sides((s) => rod([s * 560, center[1] + 34, 0], [s * 560, center[1] + 34, 2050], 17, 'acero', true)),
    ...sides((s) => box([s * 560, center[1] + 22, center[2]], [74, 78, 110], undefined, 'disco', 14)),
    ...sides((s) => ({ ...box([s * 560, center[1] + 34, 18], [90, 700, 36], undefined, 'disco', 12), loose: true })),
  ];
}

/** Brazo que cierra en arco por delante del pecho. 90 es abierto en cruz y 0, al frente. */
function sweep(shoulder: Vec3, open: number, front: Vec3, reach: number): { at: Vec3; elbow: Vec3 } {
  const dir: Vec3 = add(scale([-1, 0, 0], sin(open)), scale(front, cos(open)));
  // El codo, algo doblado, mira hacia fuera y hacia atrás: perpendicular al brazo.
  const elbow = add(add(scale([-1, 0, 0], cos(open)), scale(front, -sin(open))), [0, 0, -0.35]);
  return { at: add(shoulder, scale(dir, reach)), elbow };
}

/** Pierna con el muslo quieto y la espinilla girando en la rodilla. 0 es colgando, −90 al frente y 90 atrás. */
const swingShin = (deg: number, thigh: Vec3, x = 0): Foot => ({
  thigh: [x, thigh[1], thigh[2]],
  shin: [0, sin(deg), -cos(deg)],
  pitch: deg + 8,
  out: 4,
});

/** De pie, con las rodillas sueltas. */
const standing = (x = 130, y = 0): [Foot, Foot] => planted(x, y, 14);

/* ── Espalda ─────────────────────────────────────────────────────────────── */

function tBar(grip: number, wide: boolean): Move {
  const pivot: Vec3 = [0, 1150, 70];
  const along = (deg: number, r: number): Vec3 => add(pivot, [0, -r * cos(deg), r * sin(deg)]);
  const angle = (t: number) => at(18.4, 28.4, t);
  return {
    view: [114, 12],
    still: 0.6,
    pose: (t) => {
      const a = angle(t);
      const dir: Vec3 = [0, -cos(a), sin(a)];
      const hold = add(along(a, 1400), [-grip, 0, 14]);
      return {
        hips: [0, 210, 770],
        lean: at(53, 49, t),
        curl: [-3, -5, -14, -12],
        hands: both({ at: hold, bar: wide ? [1, 0, 0] : dir, elbow: wide ? [-0.9, 0.5, 0.4] : [-0.25, 0.8, 0.5] }),
        feet: planted(190, 60, 14),
      };
    },
    gear: (t, posed) => {
      const a = angle(t);
      const c = between(posed);
      const dir: Vec3 = [0, -cos(a), sin(a)];
      return [
        rod(pivot, along(a, 1720), 21),
        disc(along(a, 1590), dir, 172, 46),
        disc(along(a, 1645), dir, 130, 36),
        ...(wide
          ? [rod(add(c, [-grip - 70, 0, 0]), add(c, [grip + 70, 0, 0]), 15)]
          : sides((s) => rod(add(c, [s * grip, 62 * cos(a), -62 * sin(a)]), add(c, [s * grip, -62 * cos(a), 62 * sin(a)]), 15))),
        box([0, 1150, 40], [150, 130, 80], undefined, 'disco', 14),
      ];
    },
  };
}

function pulldown(grip: number, close: boolean): Move {
  const top: Vec3 = [0, -210, 2080];
  return {
    view: [146, 8],
    still: 0.55,
    pose: (t) => {
      const lift = close ? at(1600, 1075, t) : at(1545, 1070, t);
      const tip = close ? at(0, 42, t) : 0;
      return {
        hips: [0, 0, 500],
        lean: at(-6, -17, t),
        curl: [0, at(0, -5, t), -4, -6],
        hands: both({
          at: [-grip, at(-150, -205, t), lift],
          bar: close ? [0, cos(tip), sin(tip)] : [1, 0, 0.12],
          elbow: close ? [-0.45, at(-0.8, 0.3, t), -0.8] : [-0.75, at(-0.35, 0.35, t), -0.8],
        }),
        feet: planted(170, -400, 10),
      };
    },
    gear: (_, posed) => {
      const c = between(posed);
      const bar = close
        ? [
            ...sides((s) => rod(add(posed.joints[s < 0 ? 0 : 1].puno, [0, -60, -20]), add(posed.joints[s < 0 ? 0 : 1].puno, [0, 60, 20]), 15, 'disco')),
            ...sides((s) => rod(add(c, [s * grip, 0, 0]), add(c, [0, 0, 130]), 7)),
          ]
        : [
            rod(add(c, [-300, 0, 12]), add(c, [300, 0, 12]), 14),
            ...sides((s) => rod(add(c, [s * 300, 0, 12]), add(c, [s * 520, 0, -46]), 14)),
          ];
      return [
        ...bar,
        ...pulley(top, add(c, [0, 0, close ? 130 : 12])),
        ...seat([0, 0, 500]),
        roller([0, -265, 622], 420, 56),
        rod([0, -265, 622], [0, -520, 560], 18, 'acero'),
        ...tower(0, -640, 2150),
        rod([0, -640, 2130], [0, -210, 2130], 26, 'acero', true),
      ];
    },
  };
}

/** Brazo que descansa en su sitio. */
const onThigh = (at: Vec3): Hand => ({ at, bar: [-0.8, -0.5, 0], elbow: [0.6, 0.7, -0.2] });
const onHip = (at: Vec3): Hand => ({ at, bar: [0.1, 0.35, 0.95], elbow: [0.95, 0.35, 0.1] });

/* ── Pecho ───────────────────────────────────────────────────────────────── */

function inclinePress(rack: (c: Vec3) => Gear[], line: (t: number) => [y: number, z: number]): Move {
  const hips: Vec3 = [0, 0, 455];
  const lean = -57;
  return {
    view: [34, 17],
    still: 0.45,
    pose: (t) => {
      const [y, z] = line(t);
      return {
        hips,
        lean,
        curl: [0, -4, 6, 6],
        hands: both({ at: [-345, y, z], bar: [1, 0, 0], elbow: [-0.7, -0.35, -0.75] }),
        feet: planted(235, -360, 18),
      };
    },
    gear: (_, posed) => [...bench(hips, lean), ...rack(between(posed))],
  };
}

const PLATES: [number, number][] = [
  [182, 42],
  [146, 30],
];

/** Máquina de empuje: dos palancas que giran arriba, detrás de la cabeza. */
function pressMachine(hips: Vec3, lean: number, pivot: Vec3, reach: number, from: number, to: number, gripX: number, view: [number, number]): Move {
  const post = Math.max(pivot[1], onTrunk(hips, lean, 720, 260)[1]);
  const hold = (t: number): Vec3 => {
    const a = at(from, to, t);
    return [-at(gripX, gripX - 45, t), pivot[1] - reach * sin(a), pivot[2] - reach * cos(a)];
  };
  return {
    view,
    still: 0.4,
    pose: (t) => ({
      hips,
      lean,
      curl: [0, -4, 5, 5],
      hands: both({ at: hold(t), bar: [1, 0, 0.1], elbow: [-0.75, 0.15, -0.65] }),
      feet: planted(200, hips[1] - 400, 14),
    }),
    gear: (_, posed) => [
      ...seat(hips, 380, -6),
      backrest(hips, lean, 680, 40),
      ...sides((s) => {
        const p = posed.joints[s < 0 ? 0 : 1].puno;
        const out: Vec3 = [s * (Math.abs(p[0]) + 85), p[1], p[2]];
        const hub: Vec3 = [s * (gripX + 85), pivot[1], pivot[2]];
        return [rod([s * (Math.abs(p[0]) - 66), p[1], p[2]], out, 16, 'disco'), rod(out, hub, 20), disc(hub, [1, 0, 0], 52, 50)];
      }).flat(),
      rod([-gripX - 110, pivot[1], pivot[2]], [gripX + 110, pivot[1], pivot[2]], 20),
      rod([0, post, 0], [0, post, pivot[2]], 28, 'acero', true),
      rod([0, post, pivot[2]], pivot, 24, 'acero', true),
    ],
  };
}

/** Cruces con poleas a los lados, sentado o tumbado en el banco. */
function cableFly(hips: Vec3, lean: number, wheel: Vec3, lift: number, view: [number, number]): Move {
  const up: Vec3 = rotate(forward(lean), [0, 0, 1]);
  const front: Vec3 = unit(add(rotate(forward(lean), [0, -1, 0]), scale(up, lift)));
  const shoulder = onTrunk(hips, lean, 492, -6, -172);
  return {
    view,
    still: 0.5,
    pose: (t) => ({
      hips,
      lean,
      curl: [0, -4, 6, 6],
      hands: both({ ...sweep(shoulder, at(82, -11, t), front, at(520, 548, t)), bar: up }),
      feet: planted(215, hips[1] - 370, 16),
    }),
    gear: (_, posed) => [
      ...bench(hips, lean),
      ...sides((s) => handle(posed.joints[s < 0 ? 0 : 1].puno, up, [s * wheel[0], wheel[1], wheel[2]])).flat(),
      ...sides((s) => tower(s * (wheel[0] + 30), wheel[1], 1900)).flat(),
    ],
  };
}

/** Contractora y pájaros: la misma máquina, mirando a un lado o al otro. */
function pecDeck(rear: boolean): Move {
  const hips: Vec3 = [0, 0, 500];
  const lean = rear ? 6 : -4;
  const shoulder = onTrunk(hips, lean, 478, -4, -172);
  const front: Vec3 = [0, -1, 0];
  const high = shoulder[2] + 190;
  return {
    view: rear ? [150, 16] : [34, 14],
    still: rear ? 0.75 : 0.5,
    pose: (t) => ({
      hips,
      lean,
      curl: [0, 0, 0, 0],
      hands: both({ ...sweep(shoulder, rear ? at(4, 88, t) : at(84, -9, t), front, 545), bar: [0, 0, 1] }),
      feet: planted(rear ? 230 : 190, rear ? -330 : -400, 14),
    }),
    gear: (_, posed) => [
      ...seat(hips),
      rear ? box(onTrunk(hips, lean, 330, -176), [230, 62, 420], forward(lean)) : backrest(hips, lean),
      rod([0, rear ? -330 : 235, 0], [0, rear ? -330 : 235, high], 30),
      ...(rear ? [rod([0, -330, 830], [0, -200, 830], 24)] : []),
      ...sides((s) => {
        const p = posed.joints[s < 0 ? 0 : 1].puno;
        const hub: Vec3 = [s * 150, rear ? -90 : 30, high];
        return [
          rod(add(p, [0, 0, -80]), [p[0], p[1], high], 16, 'disco'),
          rod([p[0], p[1], high], hub, 18),
          disc(hub, [0, 0, 1], 44, 44),
          rod(hub, [0, rear ? -330 : 235, high], 20),
        ];
      }).flat(),
    ],
  };
}

/* ── Pierna ──────────────────────────────────────────────────────────────── */

/** Máquinas en las que solo gira la rodilla. */
function kneeMachine(from: number, to: number, front: boolean): Move {
  const hips: Vec3 = [0, 0, 590];
  const lean = -14;
  const thigh: Vec3 = [0, -1, 0.04];
  const pad = (posed: Posed, deg: number): Vec3 => {
    const ankle = mix(posed.joints[0].tobillo, posed.joints[1].tobillo, 0.5);
    const shin: Vec3 = [0, sin(deg), -cos(deg)];
    const face: Vec3 = [0, -cos(deg), -sin(deg)];
    return add(add(ankle, scale(shin, -62)), scale(face, front ? 98 : -92));
  };
  return {
    view: front ? [58, 14] : [74, 5],
    still: front ? 0.7 : 0.6,
    pose: (t) => ({
      hips,
      lean,
      curl: [0, 0, 6, 6],
      hands: both({ at: [-252, -70, 545], bar: [0, -1, 0.1], elbow: [-0.5, 0.85, 0.1] }),
      feet: both(swingShin(at(from, to, t), thigh)),
    }),
    gear: (t, posed) => {
      const knee = mix(posed.joints[0].rodilla, posed.joints[1].rodilla, 0.5);
      const end = pad(posed, at(from, to, t));
      return [
        ...seat(hips, 470),
        backrest(hips, lean),
        roller(end, 380, 54),
        rod([-225, knee[1], knee[2]], [-225, end[1], end[2]], 18),
        rod([-225, end[1], end[2]], end, 16),
        disc([-225, knee[1], knee[2]], [1, 0, 0], 60, 40),
        rod([-225, knee[1], knee[2]], [-225, -120, 440], 20),
        ...(front ? [] : [roller(add(knee, [0, 110, 122]), 400, 54)]),
        ...sides((s) => rod([s * 252, -135, 538], [s * 252, 10, 552], 15, 'disco')),
        ...sides((s) => rod([s * 252, 10, 552], [s * 150, 30, 450], 15)),
      ];
    },
  };
}

/** De puntillas sobre un escalón: el pie gira en la punta y el cuerpo sube con él. */
function onToes(pitch: number, ball: Vec3): { ankle: Vec3; foot: Foot } {
  const sole = forward(pitch);
  const ankle = sub(ball, rotate(sole, [0, -91, -53]));
  return { ankle, foot: { at: sub(ankle, rotate(sole, [0, 0, 71])), pitch, toes: Math.max(0, pitch), knee: [0, -1, 0] } };
}

function calfRaise(machine: boolean): Move {
  const step = 150;
  return {
    view: machine ? [122, 8] : [118, 8],
    still: 0.85,
    pose: (t) => {
      const { ankle, foot } = onToes(at(-20, 40, t), [-95, -60, step + 18]);
      const hips: Vec3 = [0, ankle[1] + 14, ankle[2] + 812];
      const shoulder = hips[2] + 505;
      return {
        hips,
        lean: 3,
        curl: [0, 0, 0, 0],
        hands: machine
          ? both({ at: [-232, hips[1] - 150, shoulder + 40], bar: [0.2, 0.2, 1], elbow: [-0.7, -0.1, -0.7] })
          : both({ at: [-200, -430, 1290], bar: [1, 0, 0], elbow: [-0.4, 0.1, -0.9] }),
        feet: both({ ...foot, at: [-95, (foot as { at: Vec3 }).at[1], (foot as { at: Vec3 }).at[2]] } as Foot),
      };
    },
    gear: (_, posed) => {
      const neck = mix(posed.joints[0].hombro, posed.joints[1].hombro, 0.5);
      const plate = [box([0, -130, step / 2], [520, 200, step], undefined, 'disco', 14)];
      if (!machine) {
        return [...plate, rod([-330, -430, 1290], [330, -430, 1290], 17), ...sides((s) => rod([s * 330, -430, 0], [s * 330, -430, 1290], 20))];
      }
      const lift = neck[2] + 92;
      return [
        ...plate,
        ...sides((s) => box([s * 158, neck[1] + 6, lift], [104, 210, 66], forward(-6))),
        ...sides((s) => rod([s * 150, neck[1] - 120, lift + 26], [s * 150, -620, lift + 60], 18)),
        ...sides((s) => rod([s * 232, neck[1] - 150, lift - 130], [s * 150, neck[1] - 150, lift + 20], 15, 'disco')),
        rod([-150, -620, lift + 60], [150, -620, lift + 60], 18),
        rod([0, -620, 0], [0, -620, 1900], 34, 'acero', true),
        box([0, -620, 16], [420, 260, 32], undefined, 'disco', 12),
      ];
    },
  };
}

/* ── Catálogo ────────────────────────────────────────────────────────────── */

const cableRow: Move = {
  view: [116, 12],
  still: 0.7,
  solo: true,
  pose: (t) => ({
    hips: [0, 0, 400],
    lean: at(16, -4, t),
    curl: [at(4, 0, t), at(6, -3, t), -8, -8],
    hands: [
      { at: [at(-120, -185, t), at(-700, -205, t), at(700, 660, t)], bar: [0.1, 0, 1], elbow: [-0.25, 0.6, -0.75] },
      onThigh([125, -330, 560]),
    ],
    feet: both({ at: [-125, -700, 300], pitch: -72, out: 4, knee: [-0.1, -0.2, 1] }),
  }),
  gear: (_, posed) => {
    const p = posed.joints[0].puno;
    return [
      box([0, 60, 262], [300, 620, 68]),
      ...sides((s) => rod([0, 60 + s * 220, 0], [0, 60 + s * 220, 240], 28)),
      box([0, -775, 300], [440, 40, 300], forward(18), 'disco', 14),
      ...handle(p, [0.1, 0, 1], [-60, -1250, 520]),
      ...tower(-60, -1290, 1500),
      rod([0, -160, 60], [0, -1250, 60], 28, 'acero', true),
    ];
  },
};

const pullover: Move = {
  view: [104, 8],
  still: 0.4,
  solo: true,
  pose: (t) => {
    const lean = at(30, 20, t);
    const hips: Vec3 = [0, 130, 850];
    const shoulder = onTrunk(hips, lean, 500, 0, -168);
    const a = at(128, 12, t);
    return {
      hips,
      lean,
      curl: [0, 0, -8, -8],
      hands: [
        { at: add(shoulder, [0, -565 * sin(a), -565 * cos(a)]), bar: [1, 0, 0], elbow: [-0.8, sin(a) * -0.2 + 0.4, 0.3] },
        onThigh([150, -70, 770]),
      ],
      feet: planted(150, 60, 12),
    };
  },
  gear: (_, posed) => [...handle(posed.joints[0].puno, [1, 0, 0], [-120, -1000, 2050]), ...tower(-120, -1040, 2150)],
};

const preacher: Move = {
  view: [60, 14],
  still: 0.55,
  pose: (t) => {
    const a = at(38, 150, t);
    const upper: Vec3 = [0.02, -0.74, -0.67];
    return {
      hips: [0, 0, 520],
      lean: 14,
      curl: [4, 6, 4, 4],
      hands: both({ upper, fore: [0, -sin(a + 10), -cos(a + 10)], bar: [-1, 0, 0.12] }),
      feet: planted(230, -300, 16),
    };
  },
  gear: (_, posed) => {
    const [r, l] = posed.joints;
    const elbow = mix(r.codo, l.codo, 0.5);
    const c = between(posed);
    const tilt = spin([1, 0, 0], 48);
    const face = add(elbow, rotate(tilt, [0, 0, -84]));
    return [
      ...seat([0, 0, 520], 360),
      box(add(face, rotate(tilt, [0, 60, 0])), [520, 330, 66], tilt),
      rod([0, face[1] + 20, 0], [0, face[1] + 20, face[2] - 20], 30),
      box([0, face[1] + 20, 14], [420, 240, 28], undefined, 'disco', 12),
      rod([-250, c[1], c[2]], [250, c[1], c[2]], 15, 'disco'),
      ...sides((s) => rod([s * 262, c[1], c[2]], [s * 262, elbow[1], elbow[2]], 18)),
      ...sides((s) => disc([s * 275, elbow[1], elbow[2]], [1, 0, 0], 58, 36)),
    ];
  },
};

const bayesian: Move = {
  view: [64, 8],
  still: 0.5,
  solo: true,
  pose: (t) => {
    const a = at(-14, 118, t);
    const u = at(-24, -8, t);
    return {
      hips: [0, 0, 868],
      lean: 7,
      curl: [0, 0, 0, -3],
      hands: [{ upper: [-0.1, -sin(u), -cos(u)], fore: [-0.04, -sin(a), -cos(a)], bar: [-1, 0, 0] }, onHip([196, -40, 985])],
      feet: [
        { at: [-115, 190, 0], out: 14, knee: [-0.2, -1, 0.1] },
        { at: [115, -190, 0], out: 10, knee: [0.15, -1, 0.1] },
      ],
    };
  },
  gear: (_, posed) => [...handle(posed.joints[0].puno, [-1, 0, 0], [-190, 900, 130]), ...tower(-190, 950, 1700)],
};

const curl: Move = {
  view: [38, 8],
  still: 0.5,
  pose: (t) => {
    const a = at(20, 138, t);
    const u = at(9, 17, t);
    const side: Vec3 = [-1, 0, 0];
    const palm: Vec3 = [0, -cos(a), sin(a)];
    return {
      hips: [0, 0, 880],
      lean: at(1, -2, t),
      curl: [0, 0, 0, 0],
      hands: both({ upper: [-0.06, -sin(u), -cos(u)], fore: [-0.05, -sin(a), -cos(a)], bar: add(scale(side, cos(26)), scale(palm, sin(26))) }),
      feet: standing(),
    };
  },
  gear: (t, posed) => {
    const a = at(20, 138, t);
    const c = between(posed);
    const up: Vec3 = [0, -cos(a), sin(a)];
    const g = Math.abs(posed.joints[0].puno[0]);
    const spot = (s: number, x: number, h: number): Vec3 => add(c, add([s * x, 0, 0], scale(up, h)));
    // La zeta: el tramo del agarre va inclinado y vuelve a su línea.
    const rise = 0.49;
    return [
      rod(spot(-1, g - 95, -95 * rise), spot(1, g - 95, -95 * rise), 13),
      ...sides((s) => rod(spot(s, g - 95, -95 * rise), spot(s, g + 80, 80 * rise), 13)),
      ...sides((s) => rod(spot(s, g + 80, 80 * rise), spot(s, g + 150, -95 * rise), 13)),
      ...sides((s) => rod(spot(s, g + 150, -95 * rise), spot(s, g + 300, -95 * rise), 13)),
      ...sides((s) => disc(spot(s, g + 215, -95 * rise), [1, 0, 0], 118, 36)),
      ...sides((s) => disc(spot(s, g + 252, -95 * rise), [1, 0, 0], 92, 28)),
    ];
  },
};

const flatSmith: Move = {
  view: [36, 20],
  still: 0.45,
  pose: (t) => ({
    hips: [0, 0, 560],
    lean: -90,
    curl: [0, -4, 8, 6],
    hands: both({ at: [-355, 408, at(738, 1108, t)], bar: [1, 0, 0], elbow: [-0.75, -0.4, -0.7] }),
    feet: planted(265, -330, 20),
  }),
  gear: (_, posed) => [...bench([0, 0, 560], -90), ...smith(between(posed), PLATES)],
};

const lateralCable: Move = {
  view: [12, 6],
  still: 0.75,
  solo: true,
  pose: (t) => {
    const a = at(9, 86, t);
    return {
      hips: [0, 0, 884],
      lean: at(3, 2, t),
      hands: [
        { at: [-162 - 560 * sin(a), -110 - 70 * sin(a), 1392 - 560 * cos(a) + 24 * sin(a)], bar: [0, -1, 0.1], elbow: [-0.2, 0.9, -0.3] },
        onHip([196, -40, 990]),
      ],
      feet: standing(135),
    };
  },
  gear: (_, posed) => [...handle(posed.joints[0].puno, [0, -1, 0.1], [760, -190, 120]), ...tower(800, -190, 1700)],
};

const lateralMachine: Move = {
  view: [28, 10],
  still: 0.75,
  pose: (t) => {
    const a = at(8, 84, t);
    return {
      hips: [0, 0, 500],
      lean: -3,
      hands: both({ upper: [-sin(a), -0.12, -cos(a)], fore: [-0.05, -1, 0.02], bar: [sin(a), 0, cos(a)] }),
      feet: planted(180, -400, 12),
    };
  },
  gear: (t, posed) => [
    ...seat([0, 0, 500]),
    backrest([0, 0, 500], -3),
    rod([0, 230, 0], [0, 230, 1040], 30),
    ...sides((s) => {
      const j = posed.joints[s < 0 ? 0 : 1];
      const a = at(8, 84, t);
      const out: Vec3 = [s * cos(a), 0, -sin(a)];
      const face = add(add(j.codo, scale(out, 74)), [0, -70, 0]);
      const hub: Vec3 = [s * 175, 170, j.hombro[2] + 10];
      const arm = add(add(j.codo, scale(out, 104)), [0, 170, 0]);
      return [
        disc(face, [0, 1, 0], 44, 230, 'cojin'),
        rod(add(face, [0, 100, 0]), arm, 16),
        rod(arm, hub, 18),
        disc(hub, [0, 1, 0], 46, 40),
        rod(hub, [0, 230, hub[2]], 20),
        rod(add(j.puno, scale([s * sin(a), 0, -cos(a)] as Vec3, -62)), add(j.puno, scale([s * sin(a), 0, -cos(a)] as Vec3, 62)), 14, 'disco'),
      ];
    }).flat(),
  ],
};

const pushdown: Move = {
  view: [106, 8],
  still: 0.6,
  solo: true,
  pose: (t) => {
    const a = at(118, 6, t);
    return {
      hips: [0, 0, 868],
      lean: 11,
      curl: [0, 0, -4, -4],
      hands: [{ upper: [-0.04, -0.1, -1], fore: [0.02, -sin(a), -cos(a)], bar: [1, 0, 0] }, onHip([196, -55, 985])],
      feet: planted(125, 20, 12),
    };
  },
  gear: (_, posed) => [...handle(posed.joints[0].puno, [1, 0, 0], [-190, -560, 2050]), ...tower(-190, -610, 2150)],
};

/** El pulgar mira hacia el cable, hasta donde deja la muñeca. */
function ropeGrip(fore: number): Vec3 {
  const lift = 270 - fore;
  const thumb = lift - Math.min(115, Math.max(65, lift + 13));
  return [0, cos(thumb), sin(thumb)];
}

const overhead: Move = {
  view: [46, 6],
  still: 0.45,
  pose: (t) => {
    const u = at(140, 132, t);
    const a = at(262, 136, t);
    return {
      hips: [0, 60, 850],
      lean: 17,
      curl: [2, 3, -2, -4],
      hands: both({ upper: [0.05, -sin(u), -cos(u)], fore: [at(0.3, 0.12, t), -sin(a), -cos(a)], bar: ropeGrip(a) }),
      feet: [
        { at: [-115, 250, 0], out: 10, knee: [-0.1, -1, 0.1] },
        { at: [115, -160, 0], out: 6, knee: [0.1, -1, 0.1] },
      ],
    };
  },
  gear: (t, posed) => {
    const c = between(posed);
    const from: Vec3 = [0, 900, 1420];
    const knot = add(c, scale(unit(sub(from, c)), 185));
    const along = ropeGrip(at(262, 136, t));
    return [
      // La cuerda va recta dentro del puño y se dobla al salir hacia el nudo.
      ...posed.joints.flatMap(({ puno }) => {
        const end = add(puno, scale(along, -66));
        const mouth = add(puno, scale(along, 44));
        return [rod(end, mouth, 13, 'cojin'), rod(mouth, knot, 13, 'cojin'), disc(end, along, 23, 30, 'disco')];
      }),
      ...pulley(from, knot),
      ...tower(0, 960, 2050),
    ];
  },
};

const adductor: Move = {
  view: [22, 24],
  still: 0.35,
  pose: (t) => {
    const a = at(44, 5, t);
    return {
      hips: [0, 0, 540],
      lean: -16,
      curl: [0, 0, 6, 6],
      hands: both({ at: [-258, -30, 500], bar: [0, -1, 0.1], elbow: [-0.5, 0.85, 0.1] }),
      feet: both({ thigh: [-sin(a), -cos(a), 0.02], shin: [-0.05 * sin(a), -0.12 * cos(a), -1], out: a, pitch: -6 }),
    };
  },
  gear: (t, posed) => {
    const a = at(44, 5, t);
    return [
      ...seat([0, 0, 540], 330),
      backrest([0, 0, 540], -16),
      ...sides((s) => {
        const j = posed.joints[s < 0 ? 0 : 1];
        const inner: Vec3 = [-s * cos(a), -sin(a), 0];
        const pad = add(add(j.rodilla, scale(inner, 84)), [-s * -40 * sin(a), 60 * cos(a), 0]);
        const turn = spin([0, 0, 1], s * a);
        return [
          box(pad, [48, 210, 170], turn),
          rod(add(pad, [0, 0, -60]), [pad[0], pad[1], 330], 16),
          rod([pad[0], pad[1], 330], [0, -40, 330], 20),
          box(add(j.planta, [0, -40, -14]), [120, 250, 26], times(spin([0, 0, 1], s * a), forward(-6)), 'disco', 12),
          rod(add(j.planta, [0, -20, -20]), [pad[0], pad[1], 330], 15),
          rod([s * 258, -95, 492], [s * 258, 50, 506], 15, 'disco'),
          rod([s * 258, 50, 506], [s * 150, 60, 420], 15),
        ];
      }).flat(),
    ];
  },
};

function deadlift(machine: boolean): Move {
  const pose = (t: number): Pose => {
    const lean = at(66, 2, t);
    const hips: Vec3 = [0, at(215, 0, t), at(800, 884, t)];
    const shoulder = onTrunk(hips, lean, 505, 0);
    return {
      hips,
      lean,
      curl: [0, -3, at(-18, 0, t), at(-16, 0, t)],
      hands: both(
        machine
          ? { at: [-295, at(-85, -75, t), shoulder[2] - at(538, 574, t)], bar: [0, -1, 0], elbow: [-0.6, 0.8, 0] }
          : { at: [-250, at(-128, -158, t), shoulder[2] - at(566, 563, t)], bar: [1, 0, 0], elbow: [-0.7, 0.7, 0] },
      ),
      feet: planted(125, 0, 8),
    };
  };
  if (!machine) {
    return { view: [120, 10], still: 0.2, pose, gear: (_, posed) => barbell(between(posed), [1, 0, 0], 700, [[215, 46], [170, 34]]) };
  }
  return {
    view: [120, 12],
    still: 0.2,
    pose,
    gear: (_, posed) => [
      ...sides((s) => {
        const p = posed.joints[s < 0 ? 0 : 1].puno;
        const hub: Vec3 = [s * 380, -980, 250];
        const end = add([s * 380, p[1], p[2]], scale(unit(sub([s * 380, p[1], p[2]], hub)), 170));
        return [
          rod(add(p, [0, 66, 0]), add(p, [0, -66, 0]), 15, 'disco'),
          rod(add(p, [0, -62, 0]), [s * 380, p[1] - 62, p[2]], 14),
          rod(hub, end, 20),
          disc(add([s * 435, p[1], p[2]], scale(unit(sub([s * 380, p[1], p[2]], hub)), 80)), [1, 0, 0], 165, 46),
          disc(hub, [1, 0, 0], 50, 60),
          rod(hub, [s * 380, -980, 0], 24),
        ];
      }).flat(),
      rod([-380, -980, 30], [380, -980, 30], 24),
      box([0, -40, -2], [760, 560, 24], undefined, 'disco', 10),
    ],
  };
}

const hipThrust: Move = {
  view: [82, 9],
  still: 0.85,
  pose: (t) => {
    const lean = at(-60, -92, t);
    const upper: Vec3 = [0, 520, 520];
    const hips = sub(upper, rotate(forward(lean), [0, 0, 500]));
    return {
      hips,
      lean,
      curl: [0, 0, at(12, 26, t), at(10, 20, t)],
      hands: both({ at: [-300, 186, 353], bar: [0, -1, 0], elbow: [-0.6, 0.6, 0.2] }),
      feet: planted(150, -420, 12),
    };
  },
  gear: (_, posed) => {
    const hips = mix(posed.joints[0].cadera, posed.joints[1].cadera, 0.5);
    const front = rotate(posed.trunk, [0, -1, 0]);
    const pad = add(hips, add(scale(front, 158), [0, -20, 0]));
    const hub: Vec3 = [0, 640, 470];
    return [
      box([0, 560, 340], [420, 230, 130], forward(-20)),
      rod([0, 590, 0], [0, 590, 300], 34),
      box([0, 590, 14], [520, 260, 28], undefined, 'disco', 12),
      roller(pad, 430, 62),
      ...sides((s) => rod([s * 330, pad[1], pad[2]], [s * 330, hub[1], hub[2]], 20)),
      rod([-330, pad[1], pad[2]], [330, pad[1], pad[2]], 16),
      ...sides((s) => disc([s * 330, hub[1], hub[2]], [1, 0, 0], 52, 44)),
      rod([-330, hub[1], hub[2]], [330, hub[1], hub[2]], 20),
      ...sides((s) => rod([s * 300, 114, 353], [s * 300, 250, 353], 15, 'disco')),
      ...sides((s) => rod([s * 300, 250, 353], [s * 200, 520, 320], 15)),
    ];
  },
};

const legPress: Move = {
  view: [66, 10],
  still: 0.35,
  pose: (t) => {
    const reach = at(500, 838, t);
    const d: Vec3 = [0, -Math.SQRT1_2, Math.SQRT1_2];
    const hips: Vec3 = [0, 0, 330];
    const sole = add(add(hips, scale(d, reach)), [-155, 35, 35]);
    return {
      hips,
      lean: -50,
      curl: [0, 0, 14, 12],
      hands: both({ at: [-270, -25, 330], bar: [0, -1, 0.4], elbow: [-0.6, 0.7, 0.2] }),
      feet: both({ at: sole, pitch: -135, out: 10, knee: [-0.28, 0.5, 0.85] }),
    };
  },
  gear: (_, posed) => {
    const sole = mix(posed.joints[0].planta, posed.joints[1].planta, 0.5);
    const d: Vec3 = [0, -Math.SQRT1_2, Math.SQRT1_2];
    const up: Vec3 = [0, Math.SQRT1_2, Math.SQRT1_2];
    const sled = add(add(sole, scale(d, 24)), scale(up, 40));
    const base: Vec3 = [0, -20, 90];
    return [
      box(sled, [560, 470, 44], forward(-135), 'disco', 16),
      ...sides((s) => disc(add(add(sled, scale(d, 150)), [s * 360, 0, 0]), [1, 0, 0], 165, 44)),
      rod(sled, add(sled, scale(d, 150)), 26),
      rod(add(add(sled, scale(d, 150)), [-400, 0, 0]), add(add(sled, scale(d, 150)), [400, 0, 0]), 18),
      ...sides((s) => rod(add(base, [s * 230, 0, 0]), add(add(base, [s * 230, 0, 0]), scale(d, 1500)), 20, 'acero', true)),
      backrest([0, 0, 330], -50, 680, 10),
      box([0, -70, 214], [360, 300, 66], forward(-24)),
      rod([0, 350, 0], [0, 350, 420], 30),
      box([0, 100, 24], [420, 900, 40], undefined, 'disco', 14),
      ...sides((s) => rod([s * 270, 40, 302], [s * 270, -90, 358], 15, 'disco')),
      ...sides((s) => rod([s * 270, 40, 302], [s * 170, 60, 220], 15)),
    ];
  },
};

const hackSquat: Move = {
  view: [66, 8],
  still: 0.3,
  pose: (t) => {
    const s = at(360, 752, t);
    const lean = -30;
    const hips: Vec3 = [0, -250 + s * 0.5 + 216, 240 + s * 0.866 - 125];
    return {
      hips,
      lean,
      curl: [0, 0, 8, 6],
      hands: both({ at: onTrunk(hips, lean, 520, -170, -225), bar: [0.1, 0.5, 0.86], elbow: [-0.5, -0.2, -0.85] }),
      feet: both({ at: [-165, -250, 170], pitch: -24, out: 14, knee: [-0.32, -1, 0.3] }),
    };
  },
  gear: (t, _posed) => {
    const s = at(360, 752, t);
    const lean = -30;
    const hips: Vec3 = [0, -250 + s * 0.5 + 216, 240 + s * 0.866 - 125];
    const d: Vec3 = [0, 0.5, 0.866];
    const foot: Vec3 = [0, 150, 90];
    return [
      box([0, -290, 142], [640, 460, 40], forward(-24), 'disco', 14),
      box([0, -230, 60], [500, 330, 100], undefined, 'disco', 14),
      ...sides((k) => rod(add(foot, [k * 250, 90, 0]), add(add(foot, [k * 250, 90, 0]), scale(d, 1750)), 20, 'acero', true)),
      backrest(hips, lean, 760, -70),
      ...sides((k) => box(onTrunk(hips, lean, 590, -10, k * 150), [110, 250, 80], forward(lean))),
      ...sides((k) => rod(onTrunk(hips, lean, 460, -205, k * 225), onTrunk(hips, lean, 600, -120, k * 225), 15, 'disco')),
      ...sides((k) => rod(onTrunk(hips, lean, 600, -120, k * 225), onTrunk(hips, lean, 600, 60, k * 200), 15)),
      ...sides((k) => disc(onTrunk(hips, lean, 330, 200, k * 330), [1, 0, 0], 180, 46)),
      rod(onTrunk(hips, lean, 330, 200, -370), onTrunk(hips, lean, 330, 200, 370), 18),
      rod([0, 1000, 0], [0, 1000, 1360], 26, 'acero', true),
      box([0, 420, 20], [560, 1300, 40], undefined, 'disco', 14),
    ];
  },
};

const lyingCurl: Move = {
  view: [68, 14],
  still: 0.55,
  pose: (t) => {
    const deg = at(82, 200, t);
    return {
      hips: [0, 0, 690],
      lean: 84,
      curl: [-6, -8, -18, -18],
      hands: both({ at: [-215, -610, 470], bar: [0.6, -0.8, 0], elbow: [-0.9, 0, -0.35] }),
      feet: both(swingShin(deg, [0, 1, -0.1])),
    };
  },
  gear: (t, posed) => {
    const deg = at(82, 200, t);
    const knee = mix(posed.joints[0].rodilla, posed.joints[1].rodilla, 0.5);
    const ankle = mix(posed.joints[0].tobillo, posed.joints[1].tobillo, 0.5);
    const end = add(add(ankle, scale([0, sin(deg), -cos(deg)], -62)), scale([0, cos(deg), sin(deg)], 92));
    return [
      box([0, -270, 520], [330, 720, 68], forward(-6)),
      box([0, 230, 535], [330, 330, 68], forward(6)),
      ...[-420, 160].map((y) => rod([0, y, 0], [0, y, 490], 30)),
      ...[-420, 160].map((y) => rod([-220, y, 24], [220, y, 24], 24)),
      rod([0, -420, 30], [0, 160, 30], 24),
      roller(end, 380, 54),
      rod([-225, knee[1], knee[2]], [-225, end[1], end[2]], 18),
      rod([-225, end[1], end[2]], end, 16),
      disc([-225, knee[1], knee[2]], [1, 0, 0], 60, 40),
      rod([-225, knee[1], knee[2]], [-225, 160, 40], 20),
      ...sides((s) => rod(add([s * 215, -610, 470], [-s * 45, -55, 0]), add([s * 215, -610, 470], [s * 45, 55, 0]), 15, 'disco')),
      ...sides((s) => rod(add([s * 215, -610, 470], [-s * 45, -55, 0]), [0, -560, 470], 15)),
    ];
  },
};

const crunch: Move = {
  view: [62, 10],
  still: 0.6,
  pose: (t) => {
    const lean = at(-10, 4, t);
    const c1 = at(-4, 24, t);
    const c2 = at(-4, 22, t);
    const trunk = forward(lean + c1 + c2);
    return {
      hips: [0, 0, 500],
      lean,
      curl: [c1, c2, 6, 8],
      hands: both({ upper: rotate(trunk, [-0.35, -0.75, 0.2]), fore: rotate(trunk, [0.25, 0.32, 0.92]), bar: rotate(trunk, [0.9, 0.2, 0]) }),
      feet: planted(150, -420, 8),
    };
  },
  gear: (_, posed) => {
    const [r, l] = posed.joints;
    const chest = add(mix(r.hombro, l.hombro, 0.5), rotate(posed.trunk, [0, 128, -40]));
    const c = between(posed);
    const hub: Vec3 = [0, 210, 700];
    const top = add(chest, rotate(posed.trunk, [0, 30, 60]));
    return [
      ...seat([0, 0, 500]),
      box(chest, [300, 64, 240], posed.trunk),
      ...sides((s) => rod(add(c, [s * 260, 0, 0]), add(top, [s * 200, 0, 0]), 17)),
      rod(add(c, [-260, 0, 0]), add(c, [260, 0, 0]), 15, 'disco'),
      rod(add(top, [-200, 0, 0]), add(top, [200, 0, 0]), 17),
      rod(top, hub, 22),
      disc(hub, [1, 0, 0], 60, 90),
      rod([0, 210, 0], hub, 30),
      box([0, 90, 16], [460, 560, 32], undefined, 'disco', 12),
      roller([0, -395, 175], 360, 50),
      rod([0, -395, 175], [0, -100, 120], 18),
    ];
  },
};

export const MOVES: Record<string, Move> = {
  'remo-t': tBar(58, false),
  'remo-t-densidad': tBar(58, false),
  'jalon-cerrado': pulldown(58, true),
  'jalon-pecho': pulldown(385, false),
  'gironda-uni': cableRow,
  'pull-over': pullover,
  'hombro-posterior': pecDeck(true),
  'predicador-maquina': preacher,
  'curl-bayesian': bayesian,
  'curl-barra-z': curl,
  'press-inclinado': inclinePress(
    (c) => barbell(c, [1, 0, 0], 680, PLATES),
    (t) => [at(280, 360, t), at(880, 1308, t)],
  ),
  'press-inclinado-smith': inclinePress(
    (c) => smith(c, PLATES),
    (t) => [312, at(885, 1297, t)],
  ),
  'press-inclinado-maquina': pressMachine([0, 0, 470], -36, [0, 380, 1400], 540, 28, 68, 300, [40, 12]),
  'press-plano-maquina': pressMachine([0, 0, 500], -10, [0, -215, 1590], 640, -13, 24, 300, [42, 10]),
  'press-plano-smith': flatSmith,
  'laterales-polea': lateralCable,
  'laterales-maquina': lateralMachine,
  'cruces-polea-inclinado': cableFly([0, 0, 470], -50, [860, 300, 160], 0.3, [36, 16]),
  'cruces-polea-banco': cableFly([0, 0, 480], -18, [860, 220, 980], 0, [36, 14]),
  contractora: pecDeck(false),
  'extension-triceps': pushdown,
  'triceps-nuca': overhead,
  aductor: adductor,
  'gemelo-pie': calfRaise(false),
  'gemelo-maquina': calfRaise(true),
  rumano: deadlift(false),
  'rumano-maquina': deadlift(true),
  'hip-thrust-maquina': hipThrust,
  prensa: legPress,
  jaca: hackSquat,
  'femoral-sentado': kneeMachine(-78, 24, false),
  'curl-femoral': lyingCurl,
  'extension-cuadriceps': kneeMachine(14, -80, true),
  'abs-maquina': crunch,
};
