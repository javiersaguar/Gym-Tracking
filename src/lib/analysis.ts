import { clock, duration, kg, kilos, percent, plural, setText, tonnage } from './format';
import {
  attribution,
  bestSide,
  comparableLoad,
  exerciseStats,
  isFilled,
  muscleProgress,
  prsInSession,
  sessionIndex,
  setHeaviest,
  setReps,
  sessionStats,
  type Attribution,
  type ExerciseStats,
  type MuscleProgress,
  type PrHit,
  type SessionStats,
} from './metrics';
import { placeOf, samePlace, seedsAt } from './places';
import { nextWeight, plated } from './weights';
import { MUSCLE_LABEL, type LoggedExercise, type LoggedSet, type Routine, type Session } from './types';

export type Verdict = 'record' | 'progreso' | 'sostenido' | 'bajon' | 'primera';

export const VERDICT_COPY: Record<Verdict, { title: string; tone: 'up' | 'flat' | 'down' | 'pr' }> = {
  record: { title: 'Sesión de récord', tone: 'pr' },
  progreso: { title: 'Has ido a más', tone: 'up' },
  sostenido: { title: 'Sesión sostenida', tone: 'flat' },
  bajon: { title: 'Sesión por debajo', tone: 'down' },
  primera: { title: 'Primera referencia', tone: 'flat' },
};

/** El índice frente a tu media reciente. Siempre con palabras: el color solo no
 *  informa. */
export function indexTone(index: number | null) {
  if (index == null) return { tone: 'neutral', label: 'Referencia', text: 'text-ink-muted' } as const;
  if (index >= 106) return { tone: 'good', label: 'Por encima', text: 'text-good-ink' } as const;
  if (index >= 94) return { tone: 'neutral', label: 'En línea', text: 'text-ink' } as const;
  return { tone: 'warn', label: 'Por debajo', text: 'text-warn-ink' } as const;
}

export type Note = {
  kind: 'good' | 'watch' | 'info';
  text: string;
};

export type ExerciseReview = {
  exerciseId: string;
  name: string;
  sets: number;
  tonnage: number;
  topE1RM: number;
  best: string;
  /** Cambio de fuerza frente a `against`. */
  deltaPct: number | null;
  /** Con qué se compara: este mismo día en el ciclo anterior, y si no lo hubo,
   *  la última vez que se hizo el ejercicio. */
  against: { at: number; sameDay: boolean; best: string } | null;
  restAvg: number | null;
  rirAvg: number | null;
  /** Capacidad ajustada por descanso y RIR. Es la cifra de fuerza limpia. */
  capacity: number;
  advice: { move: 'sube' | 'mantiene' | 'baja' | 'nuevo'; text: string };
};

export type Analysis = {
  stats: SessionStats;
  index: number | null;
  verdict: Verdict;
  headline: string;
  muscles: MuscleProgress[];
  prs: PrHit[];
  notes: Note[];
  exercises: ExerciseReview[];
  /** Reparto del cambio entre descanso y mejora real. Null la primera vez. */
  attribution: Attribution | null;
};

const markOf = (st: ExerciseStats): string => {
  if (!st.topSet) return 'sin marca';
  const { weight, reps } = bestSide(st.topSet);
  return setText({ weight, reps });
};

/** Lo que hiciste con este ejercicio el mismo día del ciclo anterior. La
 *  gironda del día 1 no se compara con la del día 5: van detrás de cosas
 *  distintas. Solo si ese día no la tenía se mira cualquier otro. */
function lastTime(history: Session[], exerciseId: string, dayId: string) {
  const sameDay = history.filter((s) => s.dayId === dayId);
  for (const s of [...sameDay, ...history]) {
    const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex) continue;
    const st = exerciseStats(ex);
    if (st.sets > 0) return { st, at: s.start, sameDay: s.dayId === dayId };
  }
  return null;
}

/**
 * Qué hacer la próxima vez con este ejercicio. La regla es la progresión
 * doble de toda la vida: primero llenas el rango de repeticiones, y cuando
 * todas las series llegan arriba, subes el peso.
 *
 * El RIR manda por encima del rango: si cerraste el rango pero te sobraban
 * tres repeticiones, el peso se queda corto aunque el número diga que vas
 * bien.
 */
function advise(ex: LoggedExercise, step: number, place: string): ExerciseReview['advice'] {
  const done = ex.sets.filter(isFilled);
  if (!done.length) return { move: 'nuevo', text: 'Sin series registradas.' };

  /* Por lados manda el que se quedó más corto: el peso es el mismo reto para
     los dos, y subir porque un brazo llega deja atrás al otro. */
  const repsOf = (s: LoggedSet) => Math.min(...[s.reps, s.right?.reps ?? 0].filter((r) => r > 0));
  const [low, high] = ex.repRange;
  const reps = done.map(repsOf);
  const topWeight = Math.max(...done.map(setHeaviest));
  const up = nextWeight(ex.exerciseId, topWeight, 1, step, place);

  const rirs = done.map((s) => s.rir).filter((x): x is number => x != null);
  const minRir = rirs.length ? Math.min(...rirs) : null;
  const worst = Math.min(...reps);
  const best = Math.max(...reps);

  if (done.some((s) => !s.reps || (s.right && !s.right.reps))) {
    return { move: 'mantiene', text: 'Hay una serie con un solo lado. Registra ambos para comparar la carga.' };
  }
  if (up === topWeight && worst >= low) {
    return { move: 'mantiene', text: `Mantén ${kilos(topWeight)}. Es el máximo disponible en el selector.` };
  }
  if (rirs.length === done.length && minRir != null && minRir >= 3 && worst >= low) {
    /* Entre placas ya hay cuatro o cinco kilos, y nueve en los jalones: con una
       sobra. Con discos el salto es pequeño y se dan dos. */
    const target = plated(ex.exerciseId, place) ? up : nextWeight(ex.exerciseId, up, 1, step, place);
    return {
      move: 'sube',
      text: `Ni en la serie más dura bajaste de RIR ${minRir}: el peso te queda corto. Sube a ${kilos(target)}.`,
    };
  }

  if (worst >= high) {
    return {
      move: 'sube',
      text: `Todas las series llegaron a ${high}. Sube a ${kilos(up)} y vuelve a ${low}-${low + 1}.`,
    };
  }
  if (worst < low) {
    const at = setHeaviest(done[reps.indexOf(worst)] as LoggedSet);
    const lower = nextWeight(ex.exerciseId, at, -1, step, place);
    if (!lower) return { move: 'mantiene', text: `Mantén ${kilos(at)} y busca llegar a ${low} repeticiones.` };
    return {
      move: 'baja',
      text: `Te quedaste en ${plural(worst, 'repetición', 'repeticiones')} con ${kilos(at)}. Baja a ${kilos(lower)} y cierra el rango.`,
    };
  }
  return {
    move: 'mantiene',
    text:
      best >= high
        ? `Mantén ${kilos(topWeight)} hasta llegar a ${high} en todas las series.`
        : `Mantén ${kilos(topWeight)} y busca ${best + 1} repeticiones en la primera serie.`,
  };
}

/**
 * El reparto entre el descanso y tú, contado con palabras. Null si no hay
 * cambio que contar.
 *
 * Salta también cuando el volumen parece plano, porque el caso que más despista
 * es justo ese: el mismo tonelaje con el doble de descanso no es «igual que
 * siempre», es haber rendido algo menos.
 */
export function restStory({ totalPct, restPct, realPct, restDeltaSec }: Attribution): Note | null {
  const flat = Math.abs(totalPct) < 3;
  if (flat && Math.abs(realPct) < 3) return null;

  const pct = (n: number) => percent(Math.abs(n));
  const kind = realPct >= 3 ? 'good' : realPct <= -3 ? 'watch' : 'info';
  const moved = `Has ${totalPct > 0 ? 'subido' : 'bajado'} un ${pct(totalPct)} de volumen`;
  const measured = restDeltaSec != null && Math.abs(restDeltaSec) >= 15 ? restDeltaSec : null;
  const rest =
    measured != null ? `descansar ${clock(Math.abs(measured))} ${measured > 0 ? 'más' : 'menos'} de media` : 'cambiar los descansos';

  if (Math.abs(restPct) < 1.5 && !flat) {
    return { kind, text: `${moved}. El efecto estimado del descanso es pequeño.` };
  }
  if (flat) {
    return {
      kind,
      text: `Has movido casi lo mismo que la vez anterior. Descontado el efecto de ${rest}, has rendido un ${pct(realPct)} ${realPct > 0 ? 'más' : 'menos'}.`,
    };
  }
  /* El descanso tiró para un lado y tú para el otro. */
  if (Math.sign(realPct) !== Math.sign(totalPct) && Math.abs(realPct) >= 1) {
    return {
      kind,
      text: `${moved}, pero es por ${rest}. A igual descanso habrías ${realPct > 0 ? 'subido' : 'bajado'} un ${pct(realPct)}.`,
    };
  }
  if (Math.sign(restPct) !== Math.sign(totalPct)) {
    return { kind, text: `${moved} a pesar de ${rest}. A igual descanso habría sido un ${pct(realPct)}.` };
  }
  return {
    kind,
    text: `${moved}. La app estima un efecto del ${pct(restPct)} por ${rest}.`,
  };
}

/**
 * Análisis completo de una sesión: qué ha pasado, contra qué se compara y qué
 * conviene hacer la próxima vez. `history` son las sesiones anteriores
 * ordenadas de más reciente a más antigua, sin incluir esta. Pueden ser de
 * cualquier gimnasio: aquí se compara solo con las del mismo.
 */
export function analyse(
  session: Session,
  everywhere: Session[],
  seedRefs: Record<string, { weight: number; reps: number }[]> = {},
  weightStep = 2.5,
  routines: Routine[] = [],
): Analysis {
  const place = placeOf(session, routines);
  const history = samePlace(everywhere, session, routines);
  const stats = sessionStats(session);
  const muscles = muscleProgress(session, history);
  const index = sessionIndex(muscles);
  const prs = prsInSession(session, history, seedsAt({ seedRefs, routines }, place));

  const verdict: Verdict = prs.length
    ? 'record'
    : index == null
      ? 'primera'
      : index >= 106
        ? 'progreso'
        : index >= 94
          ? 'sostenido'
          : 'bajon';

  const exercises: ExerciseReview[] = session.exercises
    .map((ex) => {
      const st = exerciseStats(ex);
      if (st.sets === 0) return null;
      const prev = lastTime(history, ex.exerciseId, session.dayId);
      const before = prev?.st.topE1RM ?? 0;
      return {
        exerciseId: ex.exerciseId,
        name: ex.name,
        sets: st.sets,
        tonnage: st.tonnage,
        topE1RM: st.topE1RM,
        best: markOf(st),
        deltaPct: before > 0 ? ((st.topE1RM - before) / before) * 100 : null,
        against: prev && { at: prev.at, sameDay: prev.sameDay, best: markOf(prev.st) },
        restAvg: st.restAvg,
        rirAvg: st.rirAvg,
        capacity: st.capacity,
        advice: advise(ex, weightStep, place),
      } satisfies ExerciseReview;
    })
    .filter((x): x is ExerciseReview => x !== null);

  const attr = attribution(session, history);
  const notes = buildNotes({ session, previous: everywhere[0], stats, muscles, prs, exercises });
  const headline = buildHeadline(verdict, index, stats, prs, muscles);

  return { stats, index, verdict, headline, muscles, prs, notes, exercises, attribution: attr };
}

function buildHeadline(
  verdict: Verdict,
  index: number | null,
  stats: SessionStats,
  prs: PrHit[],
  muscles: MuscleProgress[],
): string {
  const top = muscles[0];
  const where = top ? MUSCLE_LABEL[top.muscle].toLowerCase() : 'el entreno';

  if (verdict === 'record') {
    /* Los nombres van tal cual: en minúsculas, «Remo en T» se convierte en
       «remo en t» y deja de leerse como el ejercicio que es. */
    const one = prs[0] as PrHit;
    return prs.length === 1
      ? `Récord en ${one.name}: ${setText(one)}. ${tonnage(stats.tonnage)} en ${duration(stats.durationSec)}.`
      : `${prs.length} récords en una sola sesión, empezando por ${one.name}. ${tonnage(stats.tonnage)} en ${duration(stats.durationSec)}.`;
  }
  if (verdict === 'primera') {
    return `Primera vez que registras este día. ${tonnage(stats.tonnage)} en ${plural(stats.sets, 'serie')}: a partir de aquí ya hay con qué comparar.`;
  }
  if (verdict === 'progreso') {
    return `Índice ${index} sobre tu media reciente: has ido por encima, sobre todo en ${where}. ${tonnage(stats.tonnage)} en ${duration(stats.durationSec)}.`;
  }
  if (verdict === 'sostenido') {
    return `Índice ${index}: en línea con tus últimas sesiones. ${tonnage(stats.tonnage)} en ${duration(stats.durationSec)}, ${plural(stats.sets, 'serie')}.`;
  }
  return `Índice ${index}: por debajo de tu media reciente. Un día flojo no rompe nada, pero si se repite en ${where}, mira descanso y comida.`;
}

function buildNotes(input: {
  session: Session;
  /** El entreno anterior, en el gimnasio que fuera. */
  previous: Session | undefined;
  stats: SessionStats;
  muscles: MuscleProgress[];
  prs: PrHit[];
  exercises: ExerciseReview[];
}): Note[] {
  const { session, previous, stats, muscles, prs, exercises } = input;
  const notes: Note[] = [];

  /* Cuánto variaron los descansos dentro de la propia sesión. No es bueno ni
     malo —depende de la cola que hubiera— pero explica por qué unas series
     salieron mejor que otras. */
  const allRests = session.exercises
    .flatMap((ex) => ex.sets.filter((s) => isFilled(s) && s.restFrom !== 'auto').map((s) => s.restSec))
    .filter((x): x is number => x != null);
  if (allRests.length >= 4) {
    const min = Math.min(...allRests);
    const max = Math.max(...allRests);
    if (max - min > 120) {
      notes.push({
        kind: 'info',
        text: `Tus descansos fueron de ${clock(min)} a ${clock(max)}. El índice ya descuenta esa diferencia, así que la comparación con otros días sigue valiendo.`,
      });
    }
  }

  if (stats.rirAvg != null) {
    if (stats.rirAvg >= 3) {
      notes.push({
        kind: 'watch',
        text: `RIR medio de ${kg(stats.rirAvg, 1)}: te has dejado bastante margen. En promedio te quedaban al menos tres repeticiones.`,
      });
    } else if (stats.rirAvg <= 0.5) {
      notes.push({
        kind: 'info',
        text: `RIR medio de ${kg(stats.rirAvg, 1)}: casi todo al fallo. Te quedaba menos de una repetición de media.`,
      });
    }
  }

  /* Caída dentro del ejercicio: si la última serie pierde mucho respecto a la
     primera, o el peso no daba o llegaste ya fundido. */
  const collapses: string[] = [];
  for (const ex of session.exercises) {
    const done = ex.sets.filter(isFilled);
    if (done.length < 2) continue;
    const first = done[0]!;
    const last = done[done.length - 1]!;
    if (comparableLoad(first, last) && setReps(last) / setReps(first) < 0.6) collapses.push(ex.name);
  }
  if (collapses.length) {
    notes.push({
      kind: 'watch',
      text:
        collapses.length === 1
          ? `En ${collapses[0]} hiciste más de un ${percent(40)} menos de repeticiones en la última serie que en la primera, con la misma carga.`
          : `Caída fuerte entre la primera y la última serie en ${collapses.length} ejercicios (${collapses.slice(0, 2).join(', ')}…). Se comparan series con el mismo peso.`,
    });
  }

  const sube = exercises.filter((e) => e.advice.move === 'sube');
  if (sube.length) {
    notes.push({
      kind: 'good',
      text: `La app propone subir peso en ${sube.length === 1 ? sube[0]?.name : `${sube.length} ejercicios`}. Consulta el detalle de cada ejercicio.`,
    });
  }

  if (stats.exercisesDone < stats.exercisesPlanned) {
    const left = stats.exercisesPlanned - stats.exercisesDone;
    notes.push({
      kind: 'info',
      text: `${left === 1 ? 'Quedó' : 'Quedaron'} ${plural(left, 'ejercicio')} sin hacer. El índice compara cada ejercicio consigo mismo, así que no te penaliza.`,
    });
  }

  const flojos = muscles.filter((m) => m.index != null && m.index < 90);
  if (flojos.length && !prs.length) {
    const names = flojos.map((m) => MUSCLE_LABEL[m.muscle].toLowerCase());
    notes.push({
      kind: 'watch',
      text: `Por debajo de tu media en ${names.join(' y ')}. Mira el desglose: si lo que baja es la fuerza y no el volumen, suele ser fatiga acumulada.`,
    });
  }

  const gap = previous ? Math.round((session.start - previous.start) / 86_400_000) : null;
  if (gap != null && gap >= 7) {
    notes.push({
      kind: 'info',
      text: `Han pasado ${gap} días desde el entreno anterior. Es normal que el índice salga bajo tras un parón; no cambies la rutina por una sola sesión.`,
    });
  }

  return notes;
}
