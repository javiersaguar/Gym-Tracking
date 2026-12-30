import type { LoggedExercise, LoggedSet, Muscle, Session } from './types';
import { MUSCLES } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Cómo se mide un entreno cuando los descansos no son uniformes
 *
 * El problema: en un gimnasio lleno el descanso lo decide la cola de la
 * prensa, no tú. Si el índice premiara hacer más trabajo por minuto, un día
 * de esperas se leería como un bajón de forma, que es exactamente lo
 * contrario de lo que pasó.
 *
 * La solución tiene tres piezas:
 *
 *   1. CURVA DE RECUPERACIÓN. Con el mismo peso, las repeticiones que puedes
 *      hacer dependen de cuánto llevas parado, y esa curva se satura. Sirve
 *      para predecir qué cabía esperar con el descanso que realmente tuviste.
 *   2. CAPACIDAD AJUSTADA. Cada serie se traduce a «lo que habrías hecho
 *      descansado», usando esa curva y el RIR. Comparar capacidades entre
 *      sesiones ya no depende del descanso.
 *   3. ATRIBUCIÓN. Al comparar dos sesiones se parte la diferencia en dos: la
 *      que explica el descanso y la que es cambio real. Es lo que permite
 *      decir «has subido un 8 %, pero 3 puntos son por haber descansado más».
 *
 * La densidad (trabajo por minuto) se sigue calculando, pero fuera del
 * índice: es una medida de cómo estaba el gimnasio, no de cómo estás tú.
 * ──────────────────────────────────────────────────────────────────────── */

/* ── 1. Curva de recuperación ────────────────────────────────────────────── */

/**
 * Fracción del rendimiento disponible tras `t` segundos de descanso, respecto
 * a estar fresco. Exponencial saturante: sube rápido al principio y se aplana.
 *
 *   t=60s → 0,71    t=120s → 0,83    t=180s → 0,90    t=300s → 0,97
 *
 * Los valores son coherentes con lo publicado sobre intervalos de descanso y
 * repeticiones sostenidas a carga fija. Es una media poblacional, no una
 * medida tuya: sirve para descontar el efecto del descanso, no para predecir
 * tu serie exacta.
 */
export const RECOVERY_FLOOR = 0.5;
export const RECOVERY_TAU = 110;

export function recovery(restSec: number): number {
  const t = Math.max(0, restSec);
  return RECOVERY_FLOOR + (1 - RECOVERY_FLOOR) * (1 - Math.exp(-t / RECOVERY_TAU));
}

/** Desgaste acumulado dentro del mismo ejercicio: aunque descanses de sobra,
 *  la cuarta serie no sale como la primera. */
const CUMULATIVE_FATIGUE = 0.97;

/**
 * Rendimiento esperado de la serie `index` (0 = primera) con el descanso que
 * tuvo, en fracción de lo que daría estando fresco.
 *
 * La primera serie de un ejercicio se toma como fresca: viene de cambiar de
 * máquina, y su descanso previo no es comparable con el de entre series.
 */
export function expectedPerformance(index: number, restSec: number | null): number {
  if (index === 0) return 1;
  const rest = restSec ?? 120;
  return recovery(rest) * CUMULATIVE_FATIGUE ** (index - 1);
}

/* ── 2. Capacidad ────────────────────────────────────────────────────────── */

/** Segundos de trabajo estimados para una serie. Solo se mide el descanso;
 *  el tiempo bajo la barra se estima a ritmo estándar (~3,5 s por repetición
 *  más la entrada y salida de la máquina). */
export function workSeconds(reps: number): number {
  return Math.max(0, reps) * 3.5 + 10;
}

/** 1RM estimado por la fórmula de Epley. Por encima de 15 repeticiones la
 *  fórmula se dispara, así que ahí se corta: deja de ser un dato de fuerza. */
export function e1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  return weight * (1 + Math.min(reps, 15) / 30);
}

/**
 * 1RM estimado contando las repeticiones que quedaban en la recámara.
 *
 * Una serie de 7 con 3 de margen demuestra más fuerza que una de 7 al fallo,
 * y sin el RIR las dos se apuntarían igual. Cuando no hay RIR se asume 0, que
 * es lo conservador: se cuenta solo lo demostrado.
 */
export function e1RMCapacity(weight: number, reps: number, rir: number | null): number {
  return e1RM(weight, reps + Math.max(0, rir ?? 0));
}

/**
 * Capacidad demostrada por una serie: el 1RM estimado contando el RIR.
 *
 * A propósito **no** se divide por la curva de recuperación. Normalizar aquí
 * parecía elegante y estaba mal: convertía «he hecho lo mismo descansando
 * más» en una caída de fuerza del 20 %, con lo que el índice seguía bailando
 * al ritmo de la cola de la prensa, solo que al revés. La fuerza es lo que
 * levantaste; el efecto del descanso vive en el volumen, que es donde de
 * verdad manda, y allí se descuenta.
 */
export function demonstratedCapacity(set: LoggedSet): number {
  /* Por lados, la capacidad es la del lado que más demostró: es lo que se ha
     probado que se puede hacer, no el promedio de los dos brazos. */
  return Math.max(
    set.reps > 0 ? e1RMCapacity(set.weight, set.reps, set.rir) : 0,
    set.right?.reps ? e1RMCapacity(set.right.weight, set.right.reps, set.rir) : 0,
  );
}

/**
 * Cuánto limitó de verdad la fatiga a esta serie, de 0 a 1.
 *
 * Es la pieza que faltaba. Las series de esta rutina son prescritas: paras a
 * las 8 porque pone 8, no porque no puedas más. Si te sobraban tres
 * repeticiones, el descanso no decidió nada y no hay nada que descontar; solo
 * cuando acabas cerca del fallo el descanso explica el resultado.
 *
 * Sin RIR apuntado se aplica un valor intermedio: ni se ignora el descanso ni
 * se le atribuye todo el mérito.
 */
export function fatigueLimited(rir: number | null): number {
  if (rir == null) return 0.6;
  if (rir <= 1) return 1;
  if (rir >= 4) return 0;
  return (4 - rir) / 3;
}

/* ── Qué vale una serie ──────────────────────────────────────────────────── */

/**
 * Cuánto cuenta una repetición parcial. Media: mueve trabajo de verdad, pero
 * no el mismo que un recorrido completo, y contarla entera premiaría acortar
 * el rango.
 */
export const PARTIAL_WEIGHT = 0.5;

/**
 * Repeticiones completas de una serie, sumando el segundo lado si se apuntó.
 *
 * Un lado ausente no se supone igual al otro: se cuenta lo que hay escrito y
 * nada más. Suponerlo doblaría de golpe el histórico de los unilaterales ya
 * apuntados, y un histórico no se reescribe solo.
 */
export function setReps(s: LoggedSet): number {
  return s.reps + (s.right?.reps ?? 0);
}

/** Tonelaje de una serie: los dos lados, y las parciales a media repetición. */
export function setTonnage(s: LoggedSet): number {
  const full = s.weight * s.reps + (s.right ? s.right.weight * s.right.reps : 0);
  const partials = (s.partials ?? 0) * PARTIAL_WEIGHT;
  return full + s.weight * partials + (s.right ? s.right.weight * partials : 0);
}

/** El peso más alto de la serie, mire el lado que mire. */
export function setHeaviest(s: LoggedSet): number {
  return Math.max(s.weight, s.right?.weight ?? 0);
}

/** El lado que firma la marca de la serie: el que más demostró. */
export function bestSide(s: LoggedSet): { weight: number; reps: number } {
  const left = { weight: s.weight, reps: s.reps };
  return s.right && e1RM(s.right.weight, s.right.reps) > e1RM(s.weight, s.reps) ? s.right : left;
}

/** El mejor 1RM estimado de la serie: el lado que más demostró. */
export function setE1RM(s: LoggedSet): number {
  return Math.max(e1RM(s.weight, s.reps), s.right ? e1RM(s.right.weight, s.right.reps) : 0);
}

export function isFilled(s: LoggedSet): boolean {
  /* Vale con que haya repeticiones en algún lado: una serie apuntada solo con
     el brazo derecho es una serie hecha. */
  return s.done && setReps(s) > 0;
}


/* ── Estadísticas por ejercicio ──────────────────────────────────────────── */

export type ExerciseStats = {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  tonnage: number;
  topE1RM: number;
  topSet: LoggedSet | null;
  heaviest: number;
  /** Mejor capacidad demostrada (1RM estimado con el RIR dentro). */
  capacity: number;
  restAvg: number | null;
  /** Descansos medidos, en orden de serie. */
  rests: (number | null)[];
  rirAvg: number | null;
  timeSec: number;
  density: number;
};

/* Un ejercicio apuntado no cambia: al tocar una serie se crea otro objeto. Así
   que lo calculado vale mientras exista, y abrir el histórico no repite la
   misma cuenta cientos de veces. */
const cache = new WeakMap<LoggedExercise, ExerciseStats>();

export function exerciseStats(ex: LoggedExercise): ExerciseStats {
  const known = cache.get(ex);
  if (known) return known;
  const stats = computeStats(ex);
  cache.set(ex, stats);
  return stats;
}

function computeStats(ex: LoggedExercise): ExerciseStats {
  const done = ex.sets.filter(isFilled);
  let tonnage = 0;
  let reps = 0;
  let topE1RM = 0;
  let topSet: LoggedSet | null = null;
  let heaviest = 0;
  let capacity = 0;
  let timeSec = 0;
  const restsMeasured: number[] = [];
  const rirs: number[] = [];
  const rests: (number | null)[] = [];

  for (const s of done) {
    tonnage += setTonnage(s);
    reps += setReps(s);
    heaviest = Math.max(heaviest, setHeaviest(s));

    const est = setE1RM(s);
    if (est > topE1RM) {
      topE1RM = est;
      topSet = s;
    }
    capacity = Math.max(capacity, demonstratedCapacity(s));
    timeSec += workSeconds(setReps(s)) + (s.restSec ?? 0) + (s.sideRestSec ?? 0);
    rests.push(s.restSec);
    if (s.restSec != null) restsMeasured.push(s.restSec);
    if (s.rir != null) rirs.push(s.rir);
  }

  return {
    exerciseId: ex.exerciseId,
    name: ex.name,
    sets: done.length,
    reps,
    tonnage,
    topE1RM,
    topSet,
    heaviest,
    capacity,
    restAvg: restsMeasured.length ? restsMeasured.reduce((a, b) => a + b, 0) / restsMeasured.length : null,
    rests,
    rirAvg: rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null,
    timeSec,
    density: timeSec > 0 ? tonnage / (timeSec / 60) : 0,
  };
}

/* ── Estadísticas por grupo muscular ─────────────────────────────────────── */

/** A partir de qué parte del ejercicio un músculo es de los que lo hacen. */
const MAIN_SHARE = 0.4;

/** Se llevan algo de carga, pero solo acompañan: esa serie no es suya. */
const HOLDS: Record<string, Muscle> = { 'hip-thrust-maquina': 'cuadriceps', prensa: 'femoral' };

/**
 * Cuántas series le cuenta un ejercicio a un músculo: una entera si es de los
 * que lo hacen y media si solo ayuda.
 *
 * No es el reparto de kilos. Aquel suma 1 por ejercicio y va bien para no
 * contar el mismo peso dos veces, pero comparado con las series que recomiendan
 * los estudios siempre diría que te quedas corto. Este es su mismo recuento, el
 * «fraccionado» de Pelland y otros (Sports Medicine, 2026), que de los tres que
 * probaron con 67 estudios es el que mejor explica los resultados.
 */
export function setCredit(exerciseId: string, muscle: Muscle, share: number): number {
  if (share >= MAIN_SHARE) return 1;
  return share <= 0 || HOLDS[exerciseId] === muscle ? 0 : 0.5;
}

export type MuscleStats = {
  muscle: Muscle;
  /** Series repartidas: cada una cuenta según cuánto del ejercicio recae
   *  sobre este grupo, no 1 entera para todos los que participan. */
  sets: number;
  /** Series como las cuentan los estudios. Ver `setCredit`. */
  credit: number;
  tonnage: number;
  /** Mejor capacidad demostrada entre los ejercicios donde este grupo es el
   *  principal (share ≥ 0,5). Sin ellos no hay dato de fuerza fiable. */
  capacity: number;
  /** Mejor 1RM estimado bruto, sin ajustar. Para enseñar la marca tal cual. */
  intensity: number;
  rirAvg: number | null;
  timeSec: number;
  density: number;
};

export function muscleStats(session: Session): Map<Muscle, MuscleStats> {
  const out = new Map<Muscle, MuscleStats>();
  const rirAcc = new Map<Muscle, { sum: number; n: number }>();

  const get = (m: Muscle) => {
    let v = out.get(m);
    if (!v) {
      v = {
        muscle: m,
        sets: 0,
        credit: 0,
        tonnage: 0,
        capacity: 0,
        intensity: 0,
        rirAvg: null,
        timeSec: 0,
        density: 0,
      };
      out.set(m, v);
    }
    return v;
  };

  for (const ex of session.exercises) {
    if (ex.skipped) continue;
    const st = exerciseStats(ex);
    if (st.sets === 0) continue;
    for (const { muscle, share } of ex.muscles) {
      const v = get(muscle);
      v.sets += st.sets * share;
      v.credit += st.sets * setCredit(ex.exerciseId, muscle, share);
      v.tonnage += st.tonnage * share;
      v.timeSec += st.timeSec * share;
      if (share >= 0.5) {
        v.capacity = Math.max(v.capacity, st.capacity);
        v.intensity = Math.max(v.intensity, st.topE1RM);
      }
      if (st.rirAvg != null) {
        const acc = rirAcc.get(muscle) ?? { sum: 0, n: 0 };
        acc.sum += st.rirAvg * share;
        acc.n += share;
        rirAcc.set(muscle, acc);
      }
    }
  }

  for (const v of out.values()) {
    v.density = v.timeSec > 0 ? v.tonnage / (v.timeSec / 60) : 0;
    const acc = rirAcc.get(v.muscle);
    v.rirAvg = acc && acc.n > 0 ? acc.sum / acc.n : null;
  }
  return out;
}

/* ── Estadísticas de sesión ──────────────────────────────────────────────── */

export type SessionStats = {
  durationSec: number;
  sets: number;
  reps: number;
  tonnage: number;
  restAvg: number | null;
  restTotal: number;
  rirAvg: number | null;
  density: number;
  exercisesDone: number;
  exercisesPlanned: number;
};

export function sessionStats(session: Session): SessionStats {
  let sets = 0;
  let reps = 0;
  let tonnage = 0;
  let restTotal = 0;
  let restCount = 0;
  let exercisesDone = 0;
  let planned = 0;
  let estTime = 0;
  let rirSum = 0;
  let rirCount = 0;

  for (const ex of session.exercises) {
    if (!ex.skipped) planned += 1;
    const st = exerciseStats(ex);
    if (st.sets > 0) exercisesDone += 1;
    sets += st.sets;
    reps += st.reps;
    tonnage += st.tonnage;
    estTime += st.timeSec;
    for (const s of ex.sets) {
      if (!isFilled(s)) continue;
      if (s.restSec != null) {
        restTotal += s.restSec;
        restCount += 1;
      }
      if (s.rir != null) {
        rirSum += s.rir;
        rirCount += 1;
      }
    }
  }

  /* El reloj de pared es la medida buena, pero acotada por los dos extremos
     absurdos: por abajo no se pueden hacer las series en menos tiempo del que
     ocupan; por arriba, una sesión que se quedó abierta toda la noche no duró
     nueve horas. */
  const wall = ((session.end ?? Date.now()) - session.start) / 1000;
  const durationSec = Math.min(Math.max(wall, estTime), estTime * 3 + 1800);

  return {
    durationSec,
    sets,
    reps,
    tonnage,
    restAvg: restCount ? restTotal / restCount : null,
    restTotal,
    rirAvg: rirCount ? rirSum / rirCount : null,
    density: durationSec > 0 ? tonnage / (durationSec / 60) : 0,
    exercisesDone,
    exercisesPlanned: planned,
  };
}

/* ── 3. Progreso con atribución del descanso ─────────────────────────────── */

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] as number) : (((s[mid - 1] as number) + (s[mid] as number)) / 2);
}

/** Cuántas veces anteriores forman el listón. */
export const BASELINE_WINDOW = 3;

/**
 * Cuánto pesa cada componente del índice.
 *
 * La densidad ya no entra: era justo la que castigaba esperar por una
 * máquina. El volumen sí, pero ya descontado el efecto del descanso.
 */
const W = { capacity: 0.55, volume: 0.45 } as const;

export type MuscleProgress = {
  muscle: Muscle;
  current: MuscleStats;
  /** null cuando ninguno de sus ejercicios se había hecho antes. */
  index: number | null;
  /** Con cuántas veces anteriores se compara, y si fueron este mismo día. */
  baseline: { samples: number; sameDay: boolean } | null;
  parts: {
    /** Cambio de fuerza, con el RIR dentro. */
    capacity: number | null;
    /** Cambio de volumen tal cual, descanso incluido. */
    volume: number | null;
    /** Parte del cambio de volumen que explica solo la diferencia de descanso. */
    restEffect: number | null;
    /** Lo que queda del volumen una vez descontado el descanso. */
    volumeAdjusted: number | null;
  };
};

function ratio(now: number, base: number): number | null {
  if (base <= 0) return null;
  return Math.min(3, now / base);
}

/**
 * Con qué se compara un ejercicio: las últimas veces que se hizo **este mismo
 * día** en los ciclos anteriores.
 *
 * El mismo remo no sale igual el día que va primero que el día que va tercero,
 * y dos días de pecho con distinto número de series no son comparables. Solo si
 * este día nunca lo tuvo se miran las últimas veces en cualquier otro.
 */
function references(ex: LoggedExercise, dayId: string, history: Session[]) {
  const same: ExerciseStats[] = [];
  const any: ExerciseStats[] = [];
  for (const s of history) {
    const before = s.exercises.find((e) => e.exerciseId === ex.exerciseId);
    const stats = before && exerciseStats(before);
    if (!stats?.sets) continue;
    if (any.length < BASELINE_WINDOW) any.push(stats);
    if (s.dayId === dayId && same.push(stats) === BASELINE_WINDOW) break;
  }
  if (!any.length) return null;
  return { stats: same.length ? same : any, sameDay: same.length > 0 };
}

/** Lo que cabía esperar hoy frente a la otra vez, solo por los descansos. Serie
 *  contra serie: hacer una más no es haber descansado mejor. */
function restRatio(now: ExerciseStats, then: ExerciseStats): number {
  const n = Math.min(now.sets, then.sets);
  const sum = (st: ExerciseStats) =>
    st.rests.slice(0, n).reduce((a: number, rest, i) => a + expectedPerformance(i, rest), 0);
  return sum(now) / sum(then);
}

/** Cómo ha ido un ejercicio frente a sí mismo. */
function exerciseChange(ex: LoggedExercise, dayId: string, history: Session[]) {
  const now = exerciseStats(ex);
  const ref = now.sets > 0 ? references(ex, dayId, history) : null;
  if (!ref) return null;
  /* Otro día puede llevar otra cantidad de series: ahí se compara por serie. */
  const volume = (st: ExerciseStats) => (ref.sameDay ? st.tonnage : st.tonnage / st.sets);
  /* Se amortigua según lo cerca del fallo que se llegara: si sobraban
     repeticiones, el descanso no limitó nada y no hay nada que descontar. */
  const rest = median(ref.stats.map((then) => restRatio(now, then)));
  return {
    capacity: ratio(now.capacity, median(ref.stats.map((st) => st.capacity))),
    volume: ratio(volume(now), median(ref.stats.map(volume))),
    rest: 1 + (rest - 1) * fatigueLimited(now.rirAvg),
    samples: ref.stats.length,
    sameDay: ref.sameDay,
  };
}

/** Media ponderada que se salta los huecos. Null si no queda nada. */
function weighted(rows: { value: number | null; weight: number }[]): number | null {
  let num = 0;
  let den = 0;
  for (const { value, weight } of rows) {
    if (value == null || weight <= 0) continue;
    num += value * weight;
    den += weight;
  }
  return den > 0 ? num / den : null;
}

/**
 * Compara una sesión contra las anteriores, grupo por grupo, separando lo que
 * explica el descanso de lo que es cambio real.
 *
 * Cada ejercicio se compara consigo mismo y luego se juntan por músculo, según
 * las series que le tocan. Comparar el grupo entero de golpe mezclaba días con
 * ejercicios distintos: un tríceps que solo entraba de rebote en el press salía
 * con «−100 % de fuerza» por no haber hecho ese día su extensión.
 *
 * `history` debe venir ordenado de más reciente a más antiguo y **no** incluir
 * la sesión que se está evaluando.
 */
export function muscleProgress(session: Session, history: Session[]): MuscleProgress[] {
  const changes = session.exercises
    .filter((ex) => !ex.skipped)
    .map((ex) => ({ ex, sets: exerciseStats(ex).sets, change: exerciseChange(ex, session.dayId, history) }));

  const out: MuscleProgress[] = [];
  for (const [muscle, current] of muscleStats(session)) {
    if (current.sets < 0.5) continue;

    const rows = changes.flatMap(({ ex, sets, change }) => {
      const share = ex.muscles.find((m) => m.muscle === muscle)?.share ?? 0;
      return change && share > 0 ? [{ change, share, weight: share * sets }] : [];
    });

    /* La fuerza solo la firma un ejercicio en el que el grupo es el principal. */
    const capacity = weighted(rows.map((r) => ({ value: r.share >= 0.5 ? r.change.capacity : null, weight: r.weight })));
    const volume = weighted(rows.map((r) => ({ value: r.change.volume, weight: r.weight })));
    const restEffect = weighted(rows.map((r) => ({ value: r.change.rest, weight: r.weight })));
    const volumeAdjusted = volume != null && restEffect ? Math.min(3, volume / restEffect) : volume;

    const index = weighted([
      { value: capacity, weight: W.capacity },
      { value: volumeAdjusted, weight: W.volume },
    ]);

    out.push({
      muscle,
      current,
      index: index == null ? null : Math.round(index * 100),
      baseline: rows.length
        ? {
            samples: Math.max(...rows.map((r) => r.change.samples)),
            sameDay: rows.every((r) => r.change.sameDay),
          }
        : null,
      parts: { capacity, volume, restEffect, volumeAdjusted },
    });
  }

  out.sort((a, b) => b.current.tonnage - a.current.tonnage);
  return out;
}

/** Un único índice para la sesión: la media de los grupos, pesada por
 *  tonelaje, para que un gemelo no valga lo mismo que una prensa. */
export function sessionIndex(progress: MuscleProgress[]): number | null {
  let num = 0;
  let den = 0;
  for (const p of progress) {
    if (p.index == null) continue;
    const w = Math.max(p.current.tonnage, 1);
    num += p.index * w;
    den += w;
  }
  return den > 0 ? Math.round(num / den) : null;
}

export type Attribution = {
  /** Cambio total de volumen frente a la referencia, en %. */
  totalPct: number;
  /** Parte explicada por haber descansado más o menos, en %. */
  restPct: number;
  /** Parte que no explica el descanso: cambio real, en %. */
  realPct: number;
  /** Diferencia de descanso medio frente a la referencia, en segundos. */
  restDeltaSec: number | null;
  /** Cuánto del movimiento total explica el descanso, de 0 a 1. */
  restShare: number;
};

/**
 * Reparte el cambio de volumen de una sesión entre lo que explica el descanso
 * y lo que es cambio real. Es la respuesta a «¿he mejorado o es que hoy había
 * cola en la prensa?».
 *
 * El reparto es multiplicativo —total = descanso × real— porque los efectos
 * se componen, no se suman; en porcentajes pequeños se lee casi igual.
 */
export function attribution(session: Session, history: Session[]): Attribution | null {
  const progress = muscleProgress(session, history);
  const usable = progress.filter((p) => p.parts.volume != null && p.parts.restEffect != null);
  if (!usable.length) return null;

  let wSum = 0;
  let total = 0;
  let rest = 0;
  for (const p of usable) {
    const w = Math.max(p.current.tonnage, 1);
    total += (p.parts.volume as number) * w;
    rest += (p.parts.restEffect as number) * w;
    wSum += w;
  }
  const totalRatio = total / wSum;
  const restRatio = rest / wSum;
  const realRatio = restRatio > 0 ? totalRatio / restRatio : totalRatio;

  const nowRest = sessionStats(session).restAvg;
  const sameDay = history.filter((s) => s.dayId === session.dayId);
  const baseRests = (sameDay.length ? sameDay : history)
    .slice(0, BASELINE_WINDOW)
    .map((s) => sessionStats(s).restAvg)
    .filter((x): x is number => x != null);

  const totalPct = (totalRatio - 1) * 100;
  const restPct = (restRatio - 1) * 100;
  const realPct = (realRatio - 1) * 100;
  const magnitude = Math.abs(restPct) + Math.abs(realPct);

  return {
    totalPct,
    restPct,
    realPct,
    restDeltaSec: nowRest != null && baseRests.length ? nowRest - median(baseRests) : null,
    restShare: magnitude > 0 ? Math.abs(restPct) / magnitude : 0,
  };
}

/* ── Récords ─────────────────────────────────────────────────────────────── */

export type PersonalBest = { e1rm: number; weight: number; reps: number; at: number | null };

/**
 * Mejor marca histórica por ejercicio. `seedRefs` son las marcas apuntadas a
 * mano antes de instalar la app: cuentan como listón, pero sin fecha.
 */
export function personalBests(
  sessions: Session[],
  seedRefs: Record<string, { weight: number; reps: number }[]> = {},
): Map<string, PersonalBest> {
  const best = new Map<string, PersonalBest>();
  const offer = (id: string, weight: number, reps: number, at: number | null) => {
    const est = e1RM(weight, reps);
    if (est <= 0) return;
    const prev = best.get(id);
    if (!prev || est > prev.e1rm) best.set(id, { e1rm: est, weight, reps, at });
  };

  for (const [id, refs] of Object.entries(seedRefs)) {
    for (const r of refs) offer(id, r.weight, r.reps, null);
  }
  for (const s of sessions) {
    for (const ex of s.exercises) {
      for (const set of ex.sets) {
        if (!isFilled(set)) continue;
        /* Los dos lados compiten por el récord: una marca con el brazo
           derecho es una marca. */
        offer(ex.exerciseId, set.weight, set.reps, set.at);
        if (set.right) offer(ex.exerciseId, set.right.weight, set.right.reps, set.at);
      }
    }
  }
  return best;
}

export type PrHit = { exerciseId: string; name: string; weight: number; reps: number; prev: number; e1rm: number };

/** Récords batidos *dentro* de esta sesión, comparando contra todo lo anterior. */
export function prsInSession(
  session: Session,
  history: Session[],
  seedRefs: Record<string, { weight: number; reps: number }[]> = {},
): PrHit[] {
  const before = personalBests(history, seedRefs);
  const hits: PrHit[] = [];

  for (const ex of session.exercises) {
    const st = exerciseStats(ex);
    if (!st.topSet || st.topE1RM <= 0) continue;
    const prev = before.get(ex.exerciseId);
    /* Sin marca previa no hay récord que batir: es simplemente la primera vez. */
    if (!prev) continue;
    if (st.topE1RM > prev.e1rm * 1.005) {
      const mark = bestSide(st.topSet);
      hits.push({
        exerciseId: ex.exerciseId,
        name: ex.name,
        weight: mark.weight,
        reps: mark.reps,
        prev: prev.e1rm,
        e1rm: st.topE1RM,
      });
    }
  }
  return hits.sort((a, b) => b.e1rm / b.prev - a.e1rm / a.prev);
}

/** Mejor peso levantado a cada número de repeticiones, para un ejercicio. */
export type RepRecord = { reps: number; weight: number; at: number; rir: number | null; e1rm: number };

export function repMaxTable(sessions: Session[], exerciseId: string): RepRecord[] {
  const best = new Map<number, RepRecord>();
  for (const s of sessions) {
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const set of ex.sets) {
        if (!isFilled(set)) continue;
        /* Cada lado se mide por su cuenta: la tabla es «el mejor peso a N
           repeticiones», y eso lo puede firmar cualquiera de los dos brazos. */
        for (const side of [set, ...(set.right ? [set.right] : [])]) {
          if (side.reps <= 0) continue;
          const prev = best.get(side.reps);
          if (!prev || side.weight > prev.weight) {
            best.set(side.reps, {
              reps: side.reps,
              weight: side.weight,
              at: set.at || s.start,
              rir: set.rir,
              e1rm: e1RM(side.weight, side.reps),
            });
          }
        }
      }
    }
  }
  return [...best.values()].sort((a, b) => a.reps - b.reps);
}

/* ── Reparto de volumen a lo largo del tiempo ────────────────────────────── */

export type Balance = {
  muscle: Muscle;
  /** Series de la ventana, contadas con `setCredit`. */
  sets: number;
  tonnage: number;
  setsPerWeek: number;
  sharePct: number;
  /** Días por semana en los que se ha entrenado el grupo. */
  freqPerWeek: number;
  rirAvg: number | null;
};

/**
 * Series por semana y músculo que se toman como referencia.
 *
 * Unas 10 son el mínimo general para crecer lo posible según la posición
 * oficial de la IUSCA (Schoenfeld y otros, 2021), y 20 es el tope del rango que
 * recomienda Baz-Valle (J Hum Kinet, 2022) para gente que ya entrena. Es la
 * misma para todos porque no hay estudios que den una por músculo.
 */
export const WEEKLY_SETS: [number, number] = [10, 20];

/**
 * Semanas que se han vivido dentro de una ventana. Con dos meses de uso, mirar
 * el último año y dividir entre 52 diría que casi no entrenas.
 */
export function weeksIn(sessions: Session[], days: number, now = Date.now()): number {
  const first = sessions.reduce((a, s) => Math.min(a, s.start), now);
  return Math.max(7, Math.min(days, (now - first) / 86_400_000)) / 7;
}

export function balance(sessions: Session[], days: number, now = Date.now()): Balance[] {
  const from = now - days * 86_400_000;
  const inWindow = sessions.filter((s) => s.start >= from);
  const weeks = weeksIn(sessions, days, now);

  const acc = new Map<Muscle, { sets: number; tonnage: number; days: Set<number>; rirSum: number; rirN: number }>();
  for (const s of inWindow) {
    const dayKey = new Date(s.start).setHours(0, 0, 0, 0);
    for (const [m, st] of muscleStats(s)) {
      const v = acc.get(m) ?? { sets: 0, tonnage: 0, days: new Set<number>(), rirSum: 0, rirN: 0 };
      v.sets += st.credit;
      v.tonnage += st.tonnage;
      /* Ayudar en una sola serie no es haberlo entrenado ese día. */
      if (st.credit >= 1) v.days.add(dayKey);
      if (st.rirAvg != null) {
        v.rirSum += st.rirAvg;
        v.rirN += 1;
      }
      acc.set(m, v);
    }
  }

  const totalTonnage = [...acc.values()].reduce((a, b) => a + b.tonnage, 0);

  return MUSCLES.map((muscle) => {
    const v = acc.get(muscle);
    return {
      muscle,
      sets: v?.sets ?? 0,
      tonnage: v?.tonnage ?? 0,
      setsPerWeek: (v?.sets ?? 0) / weeks,
      sharePct: totalTonnage > 0 ? ((v?.tonnage ?? 0) / totalTonnage) * 100 : 0,
      freqPerWeek: (v?.days.size ?? 0) / weeks,
      rirAvg: v && v.rirN > 0 ? v.rirSum / v.rirN : null,
    };
  }).sort((a, b) => b.tonnage - a.tonnage);
}

/** Tonelaje total acumulado por ejercicio dentro de una ventana. */
export type ExerciseVolume = {
  exerciseId: string;
  name: string;
  tonnage: number;
  sets: number;
  reps: number;
  sessions: number;
  bestE1RM: number;
};

export function exerciseVolumes(sessions: Session[], days: number, now = Date.now()): ExerciseVolume[] {
  const from = now - days * 86_400_000;
  const acc = new Map<string, ExerciseVolume>();

  for (const s of sessions) {
    if (s.start < from) continue;
    for (const ex of s.exercises) {
      const st = exerciseStats(ex);
      if (st.sets === 0) continue;
      const v = acc.get(ex.exerciseId) ?? {
        exerciseId: ex.exerciseId,
        name: ex.name,
        tonnage: 0,
        sets: 0,
        reps: 0,
        sessions: 0,
        bestE1RM: 0,
      };
      v.tonnage += st.tonnage;
      v.sets += st.sets;
      v.reps += st.reps;
      v.sessions += 1;
      v.bestE1RM = Math.max(v.bestE1RM, st.topE1RM);
      acc.set(ex.exerciseId, v);
    }
  }
  return [...acc.values()].sort((a, b) => b.tonnage - a.tonnage);
}

/* ── Series temporales para los gráficos ─────────────────────────────────── */

export type Point = { at: number; value: number; label?: string };

/** Evolución del ejercicio, de más antiguo a más reciente. */
export function exerciseSeries(
  sessions: Session[],
  exerciseId: string,
): { e1rm: Point[]; tonnage: Point[]; capacity: Point[] } {
  const e1rm: Point[] = [];
  const tonnage: Point[] = [];
  const capacity: Point[] = [];
  const ordered = [...sessions].sort((a, b) => a.start - b.start);

  for (const s of ordered) {
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex) continue;
    const st = exerciseStats(ex);
    if (st.sets === 0) continue;
    e1rm.push({ at: s.start, value: st.topE1RM });
    tonnage.push({ at: s.start, value: st.tonnage });
    capacity.push({ at: s.start, value: st.capacity });
  }
  return { e1rm, tonnage, capacity };
}

/** Evolución del tonelaje de un grupo muscular sesión a sesión. */
export function muscleSeries(sessions: Session[], muscle: Muscle): Point[] {
  return [...sessions]
    .sort((a, b) => a.start - b.start)
    .map((s) => ({ at: s.start, stats: muscleStats(s).get(muscle) }))
    .filter((x): x is { at: number; stats: MuscleStats } => !!x.stats && x.stats.sets >= 0.5)
    .map((x) => ({ at: x.at, value: x.stats.tonnage }));
}

/**
 * Puntos de descanso frente a rendimiento para un ejercicio: cada serie que
 * no sea la primera, con el descanso que la precedió y las repeticiones que
 * salieron respecto a la primera serie de ese día.
 *
 * Sirve para mirar con los ojos si la fórmula se parece a tu realidad, en vez
 * de tener que creérsela.
 */
export type RestPoint = { rest: number; ratio: number; at: number; weight: number; reps: number; right?: LoggedSet['right'] };

/** Comparar repeticiones exige la misma carga y el mismo número de lados. */
export function comparableLoad(first: LoggedSet, set: LoggedSet): boolean {
  if (first.reps <= 0 || set.reps <= 0 || Math.abs(set.weight - first.weight) > 0.01) return false;
  if (!first.right && !set.right) return true;
  return !!first.right?.reps && !!set.right?.reps && Math.abs(set.right.weight - first.right.weight) <= 0.01;
}

export function restVsPerformance(sessions: Session[], exerciseId: string): RestPoint[] {
  const points: RestPoint[] = [];
  for (const s of sessions) {
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      const done = ex.sets.filter(isFilled);
      const first = done[0];
      if (!first || first.reps <= 0) continue;
      done.forEach((set, i) => {
        /* Un descanso puesto por la regla no es un dato: nadie lo midió. */
        if (i === 0 || set.restSec == null || set.restFrom === 'auto') return;
        /* Solo tiene sentido comparar repeticiones a la misma carga. */
        if (!comparableLoad(first, set)) return;
        points.push({
          rest: set.restSec,
          ratio: setReps(set) / setReps(first),
          right: set.right,
          at: set.at || s.start,
          weight: set.weight,
          reps: set.reps,
        });
      });
    }
  }
  return points.sort((a, b) => a.rest - b.rest);
}

/** Tendencia simple por mínimos cuadrados. Devuelve el % de cambio entre el
 *  primer y el último punto de la recta ajustada. */
export function trendPct(points: Point[]): number | null {
  if (points.length < 3) return null;
  const n = points.length;
  const xs = points.map((_, i) => i);
  const ys = points.map((p) => p.value);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += ((xs[i] as number) - mx) * ((ys[i] as number) - my);
    den += ((xs[i] as number) - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  const first = my + slope * (0 - mx);
  const last = my + slope * (n - 1 - mx);
  if (first <= 0) return null;
  return ((last - first) / first) * 100;
}
