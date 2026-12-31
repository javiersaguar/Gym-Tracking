import type { Day, Exercise, Muscle, MuscleShare, Routine } from './types';

/**
 * Catálogo de ejercicios. El id es estable y se comparte entre días a
 * propósito: la gironda del día 1 y la del día 5 son el mismo ejercicio y su
 * progreso tiene que sumar en la misma línea.
 *
 * `muscles` reparte el estímulo. Los pesos salen de qué mueve realmente cada
 * máquina, no de a qué sección del gimnasio pertenece: una prensa no es
 * cuádriceps puro y un rumano no es femoral puro.
 */
type Spec = {
  name: string;
  muscles: [Muscle, number][];
  reps: [number, number];
  load?: 'peso' | 'corporal';
  notes?: string;
  /** Se hace un lado cada vez: la app ofrece apuntar los dos por separado. */
  unilateral?: boolean;
  plates?: 'normal' | 'jalon';
};

const CATALOG = {
  'remo-t': {
    name: 'Remo en T',
    muscles: [['espalda', 0.8], ['biceps', 0.2]],
    reps: [6, 10],
  },
  'remo-t-densidad': {
    name: 'Remo en T · densidad',
    muscles: [['espalda', 0.8], ['biceps', 0.2]],
    reps: [8, 12],
    notes: 'Día de densidad: series seguidas, sin alargar el descanso.',
  },
  'jalon-cerrado': {
    plates: 'jalon',
    name: 'Jalón cerrado',
    muscles: [['espalda', 0.8], ['biceps', 0.2]],
    reps: [6, 10],
  },
  'jalon-pecho': {
    plates: 'jalon',
    name: 'Jalón al pecho',
    muscles: [['espalda', 0.8], ['biceps', 0.2]],
    reps: [6, 10],
  },
  'gironda-uni': {
    plates: 'normal',
    name: 'Gironda unilateral',
    muscles: [['espalda', 0.85], ['biceps', 0.15]],
    reps: [7, 11],
    notes: 'El peso es por lado.',
    unilateral: true,
  },
  'pull-over': {
    plates: 'normal',
    name: 'Pull over',
    muscles: [['espalda', 0.85], ['triceps', 0.15]],
    reps: [8, 12],
    unilateral: true,
  },
  'hombro-posterior': {
    plates: 'normal',
    name: 'Hombro posterior',
    muscles: [['hombro', 0.8], ['espalda', 0.2]],
    reps: [10, 15],
  },
  'predicador-maquina': {
    plates: 'normal',
    name: 'Bíceps predicador en máquina',
    muscles: [['biceps', 1]],
    reps: [6, 10],
  },
  'curl-bayesian': {
    plates: 'normal',
    name: 'Curl bayesiano',
    muscles: [['biceps', 1]],
    reps: [8, 12],
  },
  'curl-barra-z': {
    name: 'Curl con barra Z',
    muscles: [['biceps', 1]],
    reps: [6, 10],
  },
  'press-inclinado': {
    name: 'Press inclinado',
    muscles: [['pecho', 0.7], ['hombro', 0.15], ['triceps', 0.15]],
    reps: [5, 8],
  },
  'press-inclinado-smith': {
    name: 'Press inclinado en multipower',
    muscles: [['pecho', 0.7], ['hombro', 0.15], ['triceps', 0.15]],
    reps: [5, 8],
  },
  'press-inclinado-maquina': {
    name: 'Press inclinado en máquina',
    muscles: [['pecho', 0.7], ['hombro', 0.15], ['triceps', 0.15]],
    reps: [6, 10],
  },
  'press-plano-maquina': {
    name: 'Press plano en máquina',
    muscles: [['pecho', 0.7], ['triceps', 0.2], ['hombro', 0.1]],
    reps: [6, 10],
  },
  'press-plano-smith': {
    name: 'Press plano en multipower',
    muscles: [['pecho', 0.7], ['triceps', 0.2], ['hombro', 0.1]],
    reps: [5, 8],
  },
  'laterales-polea': {
    name: 'Elevaciones laterales en polea',
    muscles: [['hombro', 1]],
    reps: [10, 15],
    notes: 'El peso es por lado.',
  },
  'laterales-maquina': {
    name: 'Elevaciones laterales en máquina',
    muscles: [['hombro', 1]],
    reps: [10, 15],
  },
  'cruces-polea-inclinado': {
    name: 'Cruces de poleas inclinado',
    muscles: [['pecho', 0.9], ['hombro', 0.1]],
    reps: [10, 14],
  },
  'cruces-polea-banco': {
    name: 'Cruces de poleas con banco',
    muscles: [['pecho', 0.9], ['hombro', 0.1]],
    reps: [10, 14],
  },
  contractora: {
    plates: 'normal',
    name: 'Contractora de pecho',
    muscles: [['pecho', 1]],
    reps: [10, 14],
  },
  'extension-triceps': {
    plates: 'normal',
    name: 'Extensión de tríceps',
    muscles: [['triceps', 1]],
    reps: [8, 12],
    unilateral: true,
  },
  'triceps-nuca': {
    plates: 'normal',
    name: 'Tríceps tras nuca',
    muscles: [['triceps', 1]],
    reps: [8, 12],
    notes: 'Con el codo arriba la cabeza larga trabaja estirada: es la que más carga.',
  },
  aductor: {
    plates: 'normal',
    name: 'Aductor',
    muscles: [['aductor', 1]],
    reps: [10, 15],
  },
  'gemelo-pie': {
    name: 'Gemelo de pie',
    muscles: [['gemelo', 1]],
    reps: [10, 15],
  },
  'gemelo-maquina': {
    name: 'Gemelo en máquina',
    muscles: [['gemelo', 1]],
    reps: [10, 15],
  },
  rumano: {
    name: 'Peso muerto rumano',
    /* Con peso libre la espalda baja sujeta todo el recorrido; en la máquina,
       el apoyo se lo quita. */
    muscles: [['femoral', 0.5], ['gluteo', 0.4], ['espalda', 0.1]],
    reps: [6, 10],
  },
  'rumano-maquina': {
    name: 'Peso muerto rumano en máquina',
    muscles: [['femoral', 0.55], ['gluteo', 0.45]],
    reps: [6, 10],
  },
  'hip-thrust-maquina': {
    name: 'Hip thrust en máquina',
    muscles: [['gluteo', 0.7], ['femoral', 0.2], ['cuadriceps', 0.1]],
    reps: [8, 12],
    notes: 'Extensión de cadera con la rodilla doblada: el glúteo mayor sin que el femoral tape.',
  },
  prensa: {
    name: 'Prensa',
    muscles: [['cuadriceps', 0.65], ['gluteo', 0.25], ['femoral', 0.1]],
    reps: [6, 10],
  },
  jaca: {
    name: 'Sentadilla jaca',
    muscles: [['cuadriceps', 0.75], ['gluteo', 0.25]],
    reps: [6, 10],
  },
  'femoral-sentado': {
    plates: 'normal',
    name: 'Femoral sentado',
    muscles: [['femoral', 1]],
    reps: [8, 12],
  },
  'curl-femoral': {
    name: 'Curl femoral',
    muscles: [['femoral', 1]],
    reps: [8, 12],
  },
  'extension-cuadriceps': {
    plates: 'normal',
    name: 'Extensión de cuádriceps',
    muscles: [['cuadriceps', 1]],
    reps: [8, 12],
  },
  'abs-maquina': {
    plates: 'normal',
    name: 'Abdominales en máquina',
    muscles: [['abdomen', 1]],
    reps: [10, 15],
  },
} satisfies Record<string, Spec>;

export type CatalogId = keyof typeof CATALOG;

export const CATALOG_IDS = Object.keys(CATALOG) as CatalogId[];

// Las máquinas del pueblo que van por placas y aquí no. La prensa y la jaca
// se cargan con discos en los dos sitios.
const VILLAGE_PLATES = new Set<CatalogId>([
  'press-inclinado-maquina', 'press-plano-maquina', 'laterales-polea', 'laterales-maquina',
  'cruces-polea-inclinado', 'cruces-polea-banco', 'gemelo-maquina', 'rumano-maquina',
  'hip-thrust-maquina', 'curl-femoral',
]);

export function plateScale(id: string, place?: string): Spec['plates'] {
  if (place === VILLAGE_PLACE && VILLAGE_PLATES.has(id as CatalogId)) return 'normal';
  return (CATALOG as Record<string, Spec>)[id]?.plates;
}

export function catalogName(id: string): string {
  return (CATALOG as Record<string, Spec>)[id]?.name ?? id;
}

/**
 * Si el ejercicio se hace un lado cada vez. Es solo el valor por defecto: en
 * el entreno se puede activar o desactivar para cualquier ejercicio, porque
 * un día suelto se hace a un brazo lo que normalmente va a dos.
 */
export function isUnilateral(id: string): boolean {
  return (CATALOG as Record<string, Spec>)[id]?.unilateral === true;
}

/** Construye un ejercicio de la rutina a partir del catálogo. */
export function makeExercise(id: CatalogId | string, plannedSets: number): Exercise {
  const spec = (CATALOG as Record<string, Spec>)[id];
  if (!spec) throw new Error(`Ejercicio desconocido: ${id}`);
  return {
    id,
    name: spec.name,
    muscles: spec.muscles.map(([muscle, share]) => ({ muscle, share })) as MuscleShare[],
    loadKind: spec.load ?? 'peso',
    plannedSets,
    repRange: spec.reps,
    ...(spec.notes ? { notes: spec.notes } : {}),
  };
}

/** Ejercicio, series y, si aquí se le llama de otra forma, el nombre. */
type Entry = [CatalogId, number, string?];

function day(id: string, name: string, short: string, entries: Entry[]): Day {
  return {
    id,
    index: 0,
    name,
    short,
    rest: false,
    exercises: entries.map(([exercise, sets, called]) => ({ ...makeExercise(exercise, sets), ...(called ? { name: called } : {}) })),
  };
}

export function restDay(id: string): Day {
  return { id, index: 0, name: 'Descanso', short: 'Off', rest: true, exercises: [] };
}

/** Numera los días por su posición. El `id` no cambia nunca: es lo que une
 *  cada entreno guardado con su día aunque el ciclo crezca o se reordene. */
export function reindex(days: Day[]): Day[] {
  return days.map((d, i) => (d.index === i + 1 ? d : { ...d, index: i + 1 }));
}

const AUTO_NAME = /^Ciclo de \d+ días$/;

/** Cambia los días de una rutina y, si el nombre los cuenta, lo pone al día. */
export function withDays(routine: Routine, days: Day[]): Routine {
  return {
    ...routine,
    days: reindex(days),
    name: AUTO_NAME.test(routine.name) ? `Ciclo de ${days.length} días` : routine.name,
  };
}

export const MAIN_ROUTINE = 'principal';
export const VILLAGE_ROUTINE = 'pueblo';
/** El sitio, que es lo que comparten las copias de su rutina. */
export const VILLAGE_PLACE = 'Pueblo';

/** El ciclo de siempre: once días, con un descanso también entre el 2 y la
 *  pierna, y el primer press de cada día de pecho en multipower. */
export function defaultRoutine(): Routine {
  return withDays(
    { id: MAIN_ROUTINE, name: 'Ciclo de 11 días', place: 'Gimnasio', days: [] },
    [
      day('d1', 'Espalda y bíceps', 'Tirón', [
        ['remo-t', 2],
        ['jalon-cerrado', 2],
        ['gironda-uni', 2],
        ['pull-over', 2],
        ['predicador-maquina', 2],
        ['curl-bayesian', 2],
      ]),
      day('d2', 'Pecho, hombro y tríceps', 'Empuje', [
        ['press-inclinado-smith', 3],
        ['press-plano-maquina', 2],
        ['laterales-maquina', 3],
        ['cruces-polea-inclinado', 3],
        ['extension-triceps', 2],
      ]),
      restDay('d2b'),
      day('d3', 'Pierna completa', 'Pierna', [
        ['aductor', 2],
        ['gemelo-pie', 3],
        ['rumano-maquina', 2],
        ['prensa', 2],
        ['femoral-sentado', 2],
        ['extension-cuadriceps', 2],
        ['abs-maquina', 2],
      ]),
      restDay('d4'),
      day('d5', 'Espalda, bíceps y posterior', 'Tirón', [
        ['remo-t-densidad', 3],
        ['jalon-pecho', 2],
        ['gironda-uni', 2],
        ['pull-over', 2],
        ['hombro-posterior', 2],
        ['predicador-maquina', 2],
        ['curl-bayesian', 2],
      ]),
      day('d6', 'Pecho, hombro y tríceps', 'Empuje', [
        ['press-plano-smith', 3],
        ['press-inclinado-maquina', 2],
        ['laterales-maquina', 3],
        ['contractora', 3],
        ['extension-triceps', 2],
      ]),
      restDay('d7'),
      day('d8', 'Pierna completa', 'Pierna', [
        ['aductor', 3],
        ['gemelo-pie', 2],
        ['prensa', 2],
        ['rumano-maquina', 2],
        ['extension-cuadriceps', 2],
        ['femoral-sentado', 2],
        ['abs-maquina', 2],
      ]),
      day('d9', 'Brazo y hombro', 'Brazo', [
        ['laterales-maquina', 3],
        ['curl-bayesian', 3],
        ['extension-triceps', 2],
        ['hombro-posterior', 2],
        ['predicador-maquina', 2],
      ]),
      restDay('d10'),
    ],
  );
}

/**
 * La rutina del pueblo: cuatro días, con las máquinas que hay allí.
 *
 * Lleva identificadores de día propios para que «el ciclo anterior» sea
 * siempre el del mismo sitio: el jalón de aquí no se rellena con los kilos del
 * jalón de allí, que es otra máquina.
 */
export function villageRoutine(): Routine {
  return withDays({ id: VILLAGE_ROUTINE, name: 'Pueblo', place: VILLAGE_PLACE, days: [] }, [
    day('p1', 'Espalda', 'Tirón', [
      ['remo-t', 3],
      ['jalon-pecho', 2],
      ['gironda-uni', 2],
      ['pull-over', 2],
      ['curl-barra-z', 3],
    ]),
    day('p2', 'Pecho', 'Empuje', [
      ['press-inclinado-smith', 3],
      ['press-plano-maquina', 2],
      ['laterales-maquina', 3],
      ['cruces-polea-banco', 3],
      ['extension-triceps', 2, 'Extensión de tríceps unilateral'],
      ['triceps-nuca', 2],
    ]),
    day('p3', 'Brazo', 'Brazo', [
      ['laterales-maquina', 3],
      ['curl-barra-z', 2],
      ['extension-triceps', 2, 'Extensión de tríceps unilateral'],
      ['hombro-posterior', 2],
      ['curl-bayesian', 3],
      ['triceps-nuca', 2],
    ]),
    day('p4', 'Pierna', 'Pierna', [
      ['jaca', 3],
      ['aductor', 2],
      ['gemelo-maquina', 3],
      ['extension-cuadriceps', 2],
      ['curl-femoral', 2],
      ['rumano', 2],
    ]),
  ]);
}

/** Las rutinas que trae la app, en el orden en que se enseñan. */
export function defaultRoutines(): Routine[] {
  return [defaultRoutine(), villageRoutine()];
}

/** La rutina en uso. Nunca falla: si el id no existe, vale la primera. */
export function activeRoutine(store: { routines: Routine[]; routineId: string }): Routine {
  return store.routines.find((r) => r.id === store.routineId) ?? (store.routines[0] as Routine);
}

/* ── Poner al día la rutina que ya estaba guardada ───────────────────────── */

const TO_SMITH: Record<string, CatalogId> = {
  'press-inclinado': 'press-inclinado-smith',
  'press-inclinado-maquina': 'press-inclinado-smith',
  'press-plano-maquina': 'press-plano-smith',
};
const IS_PRESS = new Set([...Object.keys(TO_SMITH), 'press-inclinado-smith', 'press-plano-smith']);

/** El primer press del día, a multipower. Respeta las series que tuviera y no
 *  toca el resto: un día sin press se queda igual. */
function firstPressToSmith(d: Day): Day {
  const at = d.exercises.findIndex((e) => IS_PRESS.has(e.id));
  const current = d.exercises[at];
  const target = current && TO_SMITH[current.id];
  if (!current || !target || d.exercises.some((e) => e.id === target)) return d;
  return {
    ...d,
    exercises: d.exercises.map((e, i) => (i === at ? makeExercise(target, e.plannedSets) : e)),
  };
}

/** Sustituye solo el ejercicio previsto, conservando el orden y las series.
 * El registro y el entreno abierto mantienen el ejercicio que se hizo. */
export function useMachineLaterals(routine: Routine): Routine {
  if (routine.id !== MAIN_ROUTINE) return routine;
  const days = routine.days.map((day) => {
    if (day.exercises.some((ex) => ex.id === 'laterales-maquina')) return day;
    const exercises = day.exercises.map((ex) =>
      ex.id === 'laterales-polea' ? makeExercise('laterales-maquina', ex.plannedSets) : ex,
    );
    return { ...day, exercises };
  });
  return { ...routine, days };
}

/**
 * Los cambios de esta versión aplicados sobre la rutina guardada.
 *
 * Se parte de la que hay, no de la de fábrica, porque puede llevar series,
 * orden o ejercicios cambiados a mano y nada de eso se puede perder.
 */
export function upgradeRoutine(stored: Routine): Routine {
  const days = [...stored.days];
  const push = days.findIndex((d) => d.id === 'd2');
  const legs = days.findIndex((d) => d.id === 'd3');
  const together = push >= 0 && legs === push + 1 && !days[push]?.rest && !days[legs]?.rest;
  if (together && !days.some((d) => d.id === 'd2b')) days.splice(legs, 0, restDay('d2b'));

  return withDays({ ...stored, id: MAIN_ROUTINE, place: stored.place ?? 'Gimnasio' }, days.map(firstPressToSmith));
}

/**
 * Marcas que ya venían apuntadas en la hoja antes de instalar la app. No son
 * una sesión: no tienen fecha ni descansos, así que no se pueden meter en el
 * histórico sin inventarse datos. Se guardan aparte y solo sirven de listón
 * en la primera sesión de cada ejercicio.
 */
export function seedReferences(): Record<string, { weight: number; reps: number }[]> {
  return {
    'remo-t': [
      { weight: 40, reps: 8 },
      { weight: 40, reps: 7 },
    ],
    'jalon-cerrado': [
      { weight: 54, reps: 7 },
      { weight: 50, reps: 7 },
    ],
    'gironda-uni': [
      { weight: 23, reps: 7 },
      { weight: 23, reps: 6 },
    ],
    'pull-over': [
      { weight: 18, reps: 7 },
      { weight: 18, reps: 6 },
    ],
    'predicador-maquina': [
      { weight: 41, reps: 7 },
      { weight: 41, reps: 5 },
    ],
    'press-inclinado': [
      { weight: 30, reps: 6 },
      { weight: 30, reps: 5 },
    ],
    'press-plano-maquina': [
      { weight: 30, reps: 6 },
      { weight: 20, reps: 8 },
    ],
  };
}
