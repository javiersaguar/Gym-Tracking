import { isFilled } from './metrics';
import { isUnilateral } from './routine';
import type { Slot } from './timer';
import type { LoggedExercise, LoggedSet, Muscle, Session } from './types';

/* Preguntas que se le hacen a la sesión en curso. Sin efectos: la pantalla y
   las acciones leen de aquí para no contestar cada una lo suyo. */

/** Si el ejercicio se apunta un lado cada vez. Manda lo elegido a mano; sin
 *  elegir, lo que diga el catálogo. */
export function bySides(ex: LoggedExercise): boolean {
  return ex.perSide ?? isUnilateral(ex.exerciseId);
}

const LEGS = new Set<Muscle>(['cuadriceps', 'femoral', 'gluteo', 'gemelo', 'aductor']);

/** Lo que se alterna en un unilateral: los brazos o las piernas. */
export function limbs(ex: LoggedExercise): 'brazos' | 'piernas' {
  return ex.muscles[0] && LEGS.has(ex.muscles[0].muscle) ? 'piernas' : 'brazos';
}

export type Side = 'izq' | 'der';

export function sideName(ex: LoggedExercise, side: Side): string {
  if (limbs(ex) === 'piernas') return side === 'izq' ? 'pierna izquierda' : 'pierna derecha';
  return side === 'izq' ? 'brazo izquierdo' : 'brazo derecho';
}

/** El lado que falta por hacer. Se empieza por el izquierdo si no se dice otra
 *  cosa. */
export function pendingSide(set: LoggedSet): Side {
  return set.sideDone === 'izq' ? 'der' : 'izq';
}

export function setAt(session: Session, slot: Slot): LoggedSet | null {
  return session.exercises[slot.exIdx]?.sets[slot.setIdx] ?? null;
}

/** ¿Hay ya alguna serie hecha? La primera del entreno no tiene un descanso
 *  delante que medir. */
export function hasStarted(session: Session): boolean {
  return session.exercises.some((ex) => ex.sets.some((s) => s.done || s.sideDone));
}

/**
 * La siguiente serie sin marcar a partir de una posición.
 *
 * Primero las que quedan de ese ejercicio, luego los ejercicios de después y
 * al final los que se dejaron atrás: es el orden en que se hacen de verdad
 * cuando la prensa está ocupada y te saltas una para volver luego.
 */
export function nextSet(session: Session, from: Slot = { exIdx: 0, setIdx: -1 }): Slot | null {
  const n = session.exercises.length;
  for (let k = 0; k <= n; k++) {
    const exIdx = (from.exIdx + k) % n;
    const ex = session.exercises[exIdx];
    if (!ex || ex.skipped) continue;
    for (let i = 0; i < ex.sets.length; i++) {
      if (k === 0 && i <= from.setIdx) continue;
      if (!ex.sets[i]?.done) return { exIdx, setIdx: i };
    }
  }
  return null;
}

/** La última serie que se ha marcado, por la hora y no por el sitio. */
export function lastDone(session: Session): Slot | null {
  let slot: Slot | null = null;
  let at = 0;
  for (const [exIdx, ex] of session.exercises.entries()) {
    for (const [setIdx, s] of ex.sets.entries()) {
      if (s.done && s.at >= at) {
        at = s.at;
        slot = { exIdx, setIdx };
      }
    }
  }
  return slot;
}

/** La serie que toca ahora: la que se ha quedado con un brazo hecho o, si no
 *  hay ninguna, la que va detrás de la última marcada. */
export function currentSet(session: Session): Slot | null {
  for (const [exIdx, ex] of session.exercises.entries()) {
    const setIdx = ex.skipped ? -1 : ex.sets.findIndex((s) => s.sideDone && !s.done);
    if (setIdx >= 0) return { exIdx, setIdx };
  }
  return nextSet(session, lastDone(session) ?? undefined);
}

export type Progress = { done: number; total: number; pct: number };

export function progressOf(session: Session): Progress {
  let done = 0;
  let total = 0;
  for (const ex of session.exercises) {
    const filled = ex.sets.filter((s) => s.done).length;
    done += filled;
    total += ex.skipped ? filled : ex.sets.length;
  }
  return { done, total, pct: total ? (done / total) * 100 : 0 };
}

/** Descanso medio de lo que va de entreno, o null si aún no hay ninguno. */
export function averageRest(session: Session): number | null {
  const rests = session.exercises.flatMap((ex) =>
    ex.sets.filter((s) => isFilled(s) && s.restSec != null).map((s) => s.restSec as number),
  );
  return rests.length ? rests.reduce((a, b) => a + b, 0) / rests.length : null;
}
