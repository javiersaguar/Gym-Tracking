import { isFilled } from './metrics';
import { relativeDay } from './format';
import { placeOf, samePlace, seedsAt } from './places';
import type { LoggedExercise, LoggedSet, Session, SideEntry, Store } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * El listón de cada serie
 *
 * Marcar una serie la rellena con lo que hiciste **ese mismo día en el ciclo
 * anterior**, no con la última vez que tocaste el ejercicio. Son cosas
 * distintas: la gironda del día 1 va detrás de dos ejercicios de espalda y la
 * del día 5 detrás de otros, y comparar una con otra no dice nada.
 *
 * Solo cuando ese día no se ha hecho nunca con ese ejercicio se mira en otro
 * día, y entonces la app dice de dónde sale el número. Siempre del mismo
 * gimnasio: la primera vez que se hace en el otro, se empieza de cero.
 * ──────────────────────────────────────────────────────────────────────── */

export type RefSet = { weight: number; reps: number; right?: SideEntry | null };

export type Reference = {
  sets: RefSet[];
  /** null cuando viene de las marcas apuntadas a mano, que no tienen fecha. */
  at: number | null;
  /**
   *   · `ciclo`: el mismo día, la última vez que se hizo.
   *   · `antes`: el mismo día, pero de más atrás, porque la última vez se saltó.
   *   · `otro`: otro día, en el mismo gimnasio.
   *   · `hoja`: las marcas de antes de tener la app.
   */
  source: 'ciclo' | 'antes' | 'otro' | 'hoja';
};

const pick = (s: LoggedSet): RefSet => ({
  weight: s.weight,
  reps: s.reps,
  ...(s.right ? { right: { weight: s.right.weight, reps: s.right.reps } } : {}),
});

function setsOf(session: Session, exerciseId: string): RefSet[] {
  return session.exercises
    .filter((e) => e.exerciseId === exerciseId)
    .flatMap((e) => e.sets.filter(isFilled).map(pick));
}

/** Las marcas con las que se compara un ejercicio en un día concreto. */
export function referenceFor(
  store: Pick<Store, 'sessions' | 'seedRefs' | 'routines'>,
  exerciseId: string,
  at: { dayId: string; routineId?: string },
  exclude?: string,
): Reference | null {
  const ordered = samePlace(store.sessions, at, store.routines)
    .filter((s) => s.id !== exclude)
    .sort((a, b) => b.start - a.start);

  const sameDay = ordered.filter((s) => s.dayId === at.dayId);
  for (const [i, s] of sameDay.entries()) {
    const sets = setsOf(s, exerciseId);
    if (sets.length) return { sets, at: s.start, source: i === 0 ? 'ciclo' : 'antes' };
  }
  for (const s of ordered) {
    const sets = setsOf(s, exerciseId);
    if (sets.length) return { sets, at: s.start, source: 'otro' };
  }

  const seed = seedsAt(store, placeOf(at, store.routines))[exerciseId];
  if (seed?.length) return { sets: seed.map((x) => ({ ...x })), at: null, source: 'hoja' };
  return null;
}

/** La marca que le toca a la serie `i`. Si aquel día hiciste menos series, a
 *  las que sobran les vale la última. */
export function refSet(ref: Reference | null, i: number): RefSet | null {
  if (!ref?.sets.length) return null;
  return ref.sets[i] ?? (ref.sets[ref.sets.length - 1] as RefSet);
}

/** De dónde sale el listón, en dos palabras. */
export function sourceLabel(ref: Reference, now = Date.now()): string {
  switch (ref.source) {
    case 'ciclo':
      return 'Ciclo anterior';
    case 'antes':
      return `Este día, ${relativeDay(ref.at as number, now).toLowerCase()}`;
    case 'otro':
      return `Otro día, ${relativeDay(ref.at as number, now).toLowerCase()}`;
    case 'hoja':
      return 'Tu hoja';
  }
}

/**
 * Lo que queda escrito al marcar una serie: lo que hayas puesto tú, y en los
 * huecos lo del ciclo anterior. Nunca pisa un número tecleado.
 *
 * Por lados, si aquella vez solo se apuntó una cifra, vale para los dos. Y si
 * hoy has cambiado el peso del primero, el otro lo sigue: nadie sube dos kilos
 * y medio en un brazo y se queda igual en el otro sin decirlo.
 */
export function fillFrom(set: LoggedSet, ref: RefSet | null, perSide: boolean): LoggedSet {
  const weight = set.weight > 0 ? set.weight : (ref?.weight ?? 0);
  const reps = set.reps > 0 ? set.reps : (ref?.reps ?? 0);
  if (!perSide) return weight === set.weight && reps === set.reps ? set : { ...set, weight, reps };

  const other = ref?.right ?? (ref ? { weight: ref.weight, reps: ref.reps } : null);
  const typed = set.right;
  const changed = set.weight > 0 && set.weight !== ref?.weight;
  const right = {
    weight: typed && typed.weight > 0 ? typed.weight : changed ? weight : (other?.weight ?? weight),
    reps: typed && typed.reps > 0 ? typed.reps : (other?.reps ?? reps),
  };
  return { ...set, weight, reps, right };
}

export type Suggestion = RefSet & { from: Reference['source'] | 'serie' };

/**
 * Lo que se propone para una serie sin rellenar, y de dónde sale.
 *
 * La primera vez que haces un ejercicio no hay ciclo anterior: a partir de la
 * segunda serie se propone lo que acabas de hacer en la primera, para que no
 * haya que teclear lo mismo tres veces.
 */
export function suggestionFor(ex: LoggedExercise, setIdx: number, ref: Reference | null): Suggestion | null {
  const base = refSet(ref, setIdx);
  if (base && ref) return { ...base, from: ref.source };
  const before = ex.sets.slice(0, setIdx).filter(isFilled).pop();
  return before ? { ...pick(before), from: 'serie' } : null;
}
