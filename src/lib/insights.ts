import {
  e1RM,
  exerciseStats,
  isFilled,
  muscleProgress,
  muscleStats,
  personalBests,
  restVsPerformance,
  sessionIndex,
  sessionStats,
  setCredit,
  trendPct,
  type PersonalBest,
  type Point,
} from './metrics';
import { MAIN_ROUTINE, catalogName } from './routine';
import { MUSCLES, type Day, type LoggedExercise, type LoggedSet, type Muscle, type Routine, type Session } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Lo que se pregunta uno al abrir Progreso
 *
 *   ¿Qué puedo entrenar hoy?             freshness
 *   ¿Voy mejor que el ciclo anterior?    cycleReview
 *   ¿Qué ejercicios suben y cuáles no?   liftTrends
 *   ¿Tengo un lado más fuerte?           sideGaps
 *   ¿Cuánto me cuesta descansar poco?    restBuckets
 *   ¿Estoy moviendo más o menos?         windowTotals, weeklyTotals
 *
 * Todo son cuentas sobre lo apuntado. Los dos umbrales que deciden qué se
 * señala —cuándo un músculo está listo y cuándo un cambio es de verdad— salen
 * de estudios, no de nuestro criterio.
 * ──────────────────────────────────────────────────────────────────────── */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** De qué rutina es un entreno. Los de antes de que hubiera varias son todos
 *  de la principal. */
export function routineOf(s: Pick<Session, 'routineId'>): string {
  return s.routineId ?? MAIN_ROUTINE;
}

/**
 * En qué gimnasio se hizo. El mismo ejercicio en otro sitio es otra máquina, y
 * sus kilos no son los mismos: 60 en la del pueblo no dicen si has mejorado
 * respecto a los 60 de siempre. Por eso las marcas nunca se mezclan.
 */
export function placeOf(s: Pick<Session, 'routineId'>, routines: Routine[]): string {
  const routine = routines.find((r) => r.id === routineOf(s));
  return routine?.place ?? routine?.name ?? 'Otra rutina';
}

/** Los sitios en los que se ha entrenado, el más reciente primero. */
export function placesOf(sessions: Session[], routines: Routine[]): string[] {
  return [...new Set([...sessions].sort((a, b) => b.start - a.start).map((s) => placeOf(s, routines)))];
}

/* ── ¿Qué puedo entrenar hoy? ────────────────────────────────────────────── */

/**
 * Horas hasta dar un músculo por recuperado.
 *
 * Tras series al fallo de press y sentadilla, la fuerza y la velocidad siguen
 * por debajo hasta 48 horas después (Morán-Navarro y otros, Eur J Appl Physiol,
 * 2017; Pareja-Blanco y otros, J Strength Cond Res, 2020). Es una media de
 * otros, no una medida tuya.
 */
export const RECOVERY_HOURS = 48;

/** Con menos de dos series, ese día no cuenta como haberlo entrenado. */
const REAL_WORK = 2;
/** Más atrás ya no dice nada de si está descansado. */
const FRESH_DAYS = 14;

export type Freshness = {
  muscle: Muscle;
  /** Cuándo acabó el último entreno que lo trabajó. Null si hace más de 14 días. */
  at: number | null;
  hours: number | null;
  sets: number;
  /** Horas que faltan para las 48. Cero si ya está listo. */
  left: number;
};

/** De lo más reciente a lo más descansado; al final, lo que no se ha tocado. */
export function freshness(sessions: Session[], now = Date.now()): Freshness[] {
  const last = new Map<Muscle, { at: number; sets: number }>();
  for (const s of sessions) {
    if (s.start < now - FRESH_DAYS * DAY || s.start > now) continue;
    const at = Math.min(now, s.end ?? s.start);
    for (const [muscle, st] of muscleStats(s)) {
      if (st.credit >= REAL_WORK && at > (last.get(muscle)?.at ?? 0)) last.set(muscle, { at, sets: st.credit });
    }
  }
  return MUSCLES.map((muscle): Freshness => {
    const hit = last.get(muscle);
    if (!hit) return { muscle, at: null, hours: null, sets: 0, left: 0 };
    const hours = (now - hit.at) / HOUR;
    return { muscle, at: hit.at, hours, sets: hit.sets, left: Math.max(0, RECOVERY_HOURS - hours) };
  }).sort((a, b) => (a.hours ?? Infinity) - (b.hours ?? Infinity));
}

/* ── ¿Qué ejercicios suben y cuáles no? ──────────────────────────────────── */

/**
 * Lo que cambia un 1RM medido dos veces sin que nadie haya cambiado: un 4,2 %
 * de mediana en 32 estudios (Grgic y otros, Sports Medicine - Open, 2020). Por
 * debajo de eso no se puede decir que se haya subido ni bajado.
 */
export const RETEST = 4.2;

export type Trend = 'sube' | 'igual' | 'baja' | 'corto';

export function trendOf(pct: number | null): Trend {
  if (pct == null) return 'corto';
  return pct > RETEST ? 'sube' : pct < -RETEST ? 'baja' : 'igual';
}

export type LiftTrend = {
  exerciseId: string;
  name: string;
  /** 1RM estimado de cada entreno de la ventana, de antiguo a reciente. */
  points: Point[];
  /** Kilos movidos en cada uno de esos entrenos. */
  tonnage: Point[];
  /** Cambio a lo largo de la ventana. Null con menos de tres entrenos. */
  pct: number | null;
  trend: Trend;
  best: PersonalBest | null;
};

/** Todos los ejercicios hechos en la ventana, los más repetidos primero. */
export function liftTrends(
  sessions: Session[],
  days: number,
  seedRefs: Record<string, { weight: number; reps: number }[]> = {},
  now = Date.now(),
): LiftTrend[] {
  const from = now - days * DAY;
  const bests = personalBests(sessions, seedRefs);
  const acc = new Map<string, { points: Point[]; tonnage: Point[] }>();
  for (const s of [...sessions].sort((a, b) => a.start - b.start)) {
    if (s.start < from) continue;
    for (const ex of s.exercises) {
      const st = exerciseStats(ex);
      if (st.topE1RM <= 0) continue;
      const v = acc.get(ex.exerciseId) ?? { points: [], tonnage: [] };
      v.points.push({ at: s.start, value: st.topE1RM });
      v.tonnage.push({ at: s.start, value: st.tonnage });
      acc.set(ex.exerciseId, v);
    }
  }
  return [...acc]
    .map(([exerciseId, { points, tonnage }]): LiftTrend => {
      const pct = trendPct(points);
      return { exerciseId, name: catalogName(exerciseId), points, tonnage, pct, trend: trendOf(pct), best: bests.get(exerciseId) ?? null };
    })
    .sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name, 'es'));
}

/* ── ¿Voy mejor que el ciclo anterior? ───────────────────────────────────── */

export type Mark = Pick<LoggedSet, 'weight' | 'reps'> & { right?: LoggedSet['right'] };

export type DayReview = {
  day: Day;
  last: Session;
  prev: Session;
  /** Cambio de fuerza y volumen, con el descanso ya descontado. */
  pct: number | null;
};

export type LiftReview = {
  key: string;
  exerciseId: string;
  name: string;
  day: Day;
  pct: number;
  now: Mark;
  before: Mark;
};

export type CycleReview = {
  days: DayReview[];
  lifts: LiftReview[];
  /** Media de los días comparados. */
  pct: number | null;
};

const mark = ({ weight, reps, right }: LoggedSet): Mark => ({ weight, reps, right });

/**
 * La última vez de cada día de la rutina frente a la anterior de ese mismo día:
 * la misma comparación con la que se rellenan las series al entrenar.
 */
export function cycleReview(sessions: Session[], routine: Routine): CycleReview {
  const recent = [...sessions].sort((a, b) => b.start - a.start);
  const days: DayReview[] = [];
  const lifts: LiftReview[] = [];

  for (const day of routine.days) {
    if (day.rest) continue;
    const [last, prev] = recent.filter((s) => s.dayId === day.id && routineOf(s) === routine.id);
    if (!last || !prev) continue;
    const index = sessionIndex(muscleProgress(last, [prev]));
    days.push({ day, last, prev, pct: index == null ? null : index - 100 });

    for (const ex of last.exercises) {
      const before = prev.exercises.find((e) => e.exerciseId === ex.exerciseId);
      const [a, b] = [exerciseStats(ex), before && exerciseStats(before)];
      if (!a.topSet || !b?.topSet || b.topE1RM <= 0) continue;
      lifts.push({
        key: `${day.id}:${ex.exerciseId}`,
        exerciseId: ex.exerciseId,
        name: ex.name,
        day,
        pct: (a.topE1RM / b.topE1RM - 1) * 100,
        now: mark(a.topSet),
        before: mark(b.topSet),
      });
    }
  }

  const known = days.flatMap((d) => (d.pct == null ? [] : [d.pct]));
  return {
    days,
    lifts: lifts.sort((a, b) => b.pct - a.pct),
    pct: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
  };
}

/* ── ¿Tengo un lado más fuerte? ──────────────────────────────────────────── */

export type SideGap = {
  exerciseId: string;
  name: string;
  /** 1RM estimado medio de cada lado. */
  left: number;
  right: number;
  /** Cuánto más hace el derecho; en negativo, el izquierdo. */
  pct: number;
  sessions: number;
  /** La diferencia pasa de lo que cambia la propia prueba de un día a otro. */
  real: boolean;
};

function sidesOf(ex: LoggedExercise): { left: number; right: number } | null {
  let left = 0;
  let right = 0;
  for (const s of ex.sets) {
    if (!isFilled(s) || !s.right) continue;
    left = Math.max(left, e1RM(s.weight, s.reps));
    right = Math.max(right, e1RM(s.right.weight, s.right.reps));
  }
  return left > 0 && right > 0 ? { left, right } : null;
}

/** Ejercicios apuntados lado a lado en la ventana, de más a menos descompensados. */
export function sideGaps(sessions: Session[], days: number, now = Date.now()): SideGap[] {
  const from = now - days * DAY;
  const acc = new Map<string, { name: string; left: number; right: number; n: number }>();
  for (const s of sessions) {
    if (s.start < from) continue;
    for (const ex of s.exercises) {
      const sides = sidesOf(ex);
      if (!sides) continue;
      const v = acc.get(ex.exerciseId) ?? { name: ex.name, left: 0, right: 0, n: 0 };
      v.left += sides.left;
      v.right += sides.right;
      v.n += 1;
      acc.set(ex.exerciseId, v);
    }
  }
  return [...acc]
    .map(([exerciseId, v]): SideGap => {
      const [left, right] = [v.left / v.n, v.right / v.n];
      const pct = ((right - left) / Math.max(left, right)) * 100;
      return { exerciseId, name: v.name, left, right, pct, sessions: v.n, real: Math.abs(pct) > RETEST };
    })
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}

/* ── ¿Cuánto me cuesta descansar poco? ───────────────────────────────────── */

export type RestBucket = {
  from: number;
  to: number | null;
  /** Repeticiones que salieron respecto a la primera serie, en %. Mediana. */
  kept: number;
  sets: number;
};

const EDGES = [60, 120, 180, 240];
/** Con menos series, una sola rara mueve la mediana. */
const ENOUGH = 5;

/** Todas las series después de la primera, con el mismo peso, juntas por lo que
 *  se descansó antes. Los tramos con pocas series no salen. */
export function restBuckets(sessions: Session[], days: number, now = Date.now()): RestBucket[] {
  const inWindow = sessions.filter((s) => s.start >= now - days * DAY);
  const ids = new Set(inWindow.flatMap((s) => s.exercises.map((e) => e.exerciseId)));
  const points = [...ids].flatMap((id) => restVsPerformance(inWindow, id));
  return EDGES.flatMap((from, i): RestBucket[] => {
    const to = EDGES[i + 1] ?? null;
    const kept = points
      .filter((p) => p.rest >= from && (to == null || p.rest < to))
      .map((p) => p.ratio * 100)
      .sort((a, b) => a - b);
    if (kept.length < ENOUGH) return [];
    const mid = kept.length >> 1;
    const median = kept.length % 2 ? kept[mid]! : (kept[mid - 1]! + kept[mid]!) / 2;
    return [{ from, to, kept: median, sets: kept.length }];
  });
}

/* ── ¿Estoy moviendo más o menos? ────────────────────────────────────────── */

export type Totals = { sessions: number; tonnage: number; sets: number; time: number };

function totalsOf(list: Session[]): Totals {
  const out = { sessions: list.length, tonnage: 0, sets: 0, time: 0 };
  for (const s of list) {
    const st = sessionStats(s);
    out.tonnage += st.tonnage;
    out.sets += st.sets;
    out.time += st.durationSec;
  }
  return out;
}

/** Lo de la ventana y lo de la ventana anterior, igual de larga. Si entonces
 *  todavía no se apuntaba nada, no hay con qué comparar. */
export function windowTotals(sessions: Session[], days: number, now = Date.now()): { current: Totals; before: Totals | null } {
  const from = now - days * DAY;
  const start = from - days * DAY;
  const first = sessions.reduce((a, s) => Math.min(a, s.start), Infinity);
  return {
    current: totalsOf(sessions.filter((s) => s.start >= from)),
    before: first <= start + 2 * DAY ? totalsOf(sessions.filter((s) => s.start >= start && s.start < from)) : null,
  };
}

/** Lunes de la semana de una fecha, a medianoche. */
function monday(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export type Week = { at: number; value: number };

/** Una suma por semana natural, de la primera con datos a la actual. */
function byWeek(sessions: Session[], count: number, now: number, measure: (s: Session) => number): Week[] {
  const sums = new Map<number, number>();
  for (const s of sessions) if (s.start <= now) sums.set(monday(s.start), (sums.get(monday(s.start)) ?? 0) + measure(s));
  const oldest = sums.size ? Math.min(...sums.keys()) : Infinity;
  const out: Week[] = [];
  for (const d = new Date(monday(now)); out.length < count && d.getTime() >= oldest; d.setDate(d.getDate() - 7)) {
    out.unshift({ at: d.getTime(), value: sums.get(d.getTime()) ?? 0 });
  }
  return out;
}

export function weeklyTonnage(sessions: Session[], count = 12, now = Date.now()): Week[] {
  return byWeek(sessions, count, now, (s) => sessionStats(s).tonnage);
}

/** Series de un músculo cada semana, contadas como en `setCredit`. */
export function weeklySets(sessions: Session[], muscle: Muscle, count = 8, now = Date.now()): Week[] {
  return byWeek(sessions, count, now, (s) =>
    s.exercises.reduce((a, ex) => {
      const share = ex.skipped ? 0 : (ex.muscles.find((m) => m.muscle === muscle)?.share ?? 0);
      return share ? a + exerciseStats(ex).sets * setCredit(ex.exerciseId, muscle, share) : a;
    }, 0),
  );
}
