import { MAIN_ROUTINE, VILLAGE_PLACE, VILLAGE_ROUTINE } from './routine';
import type { Routine, Session, Store } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * En qué gimnasio
 *
 * El mismo ejercicio en otro sitio es otra máquina, y sus kilos no son los
 * mismos: 60 en la del pueblo no dicen si has mejorado respecto a los 60 de
 * siempre. Todo lo que compara marcas (el listón de cada serie, los récords,
 * el índice, las gráficas de fuerza) mira solo los entrenos del mismo sitio.
 *
 * Lo que cuenta trabajo hecho (series por semana, recuperación, kilos) sí junta
 * los dos: el cuerpo es el mismo.
 * ──────────────────────────────────────────────────────────────────────── */

type From = Pick<Session, 'routineId'>;

/** De fábrica, por si la rutina se ha borrado y quedan sus entrenos. */
const PLACES: Record<string, string> = { [MAIN_ROUTINE]: 'Gimnasio', [VILLAGE_ROUTINE]: VILLAGE_PLACE };

/** De qué rutina es un entreno. Los de antes de que hubiera varias son todos
 *  de la principal. */
export function routineOf(s: From): string {
  return s.routineId ?? MAIN_ROUTINE;
}

export function placeOf(s: From, routines: Routine[]): string {
  const id = routineOf(s);
  const routine = routines.find((r) => r.id === id);
  return routine?.place ?? PLACES[id] ?? routine?.name ?? 'Otra rutina';
}

/** Los sitios en los que se ha entrenado, el más reciente primero. */
export function placesOf(sessions: Session[], routines: Routine[]): string[] {
  return [...new Set([...sessions].sort((a, b) => b.start - a.start).map((s) => placeOf(s, routines)))];
}

/** Los entrenos hechos en el mismo gimnasio que `like`, en el mismo orden. */
export function samePlace(sessions: Session[], like: From, routines: Routine[]): Session[] {
  const place = placeOf(like, routines);
  return sessions.filter((s) => placeOf(s, routines) === place);
}

/** Marcas de antes de tener la app: son del gimnasio de siempre. */
export function seedsAt(store: Pick<Store, 'seedRefs' | 'routines'>, place: string): Store['seedRefs'] {
  return placeOf({ routineId: MAIN_ROUTINE }, store.routines) === place ? store.seedRefs : {};
}
