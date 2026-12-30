import { describe, expect, it } from 'vitest';
import { averageRest, bySides, currentSet, lastDone, limbs, nextSet, pendingSide, progressOf, sideName } from './session';
import type { LoggedExercise, LoggedSet, Muscle, Session } from './types';

let n = 0;
const set = (at: number | null, more: Partial<LoggedSet> = {}): LoggedSet => {
  n += 1;
  return { id: `s${n}`, weight: 40, reps: 8, rir: null, restSec: null, at: at ?? 0, done: at != null, ...more };
};
const lift = (exerciseId: string, sets: LoggedSet[], more: Partial<LoggedExercise> = {}, muscle: Muscle = 'espalda'): LoggedExercise => ({
  exerciseId,
  name: exerciseId,
  muscles: [{ muscle, share: 1 }],
  loadKind: 'peso',
  repRange: [6, 10],
  sets,
  skipped: false,
  ...more,
});
const session = (exercises: LoggedExercise[]): Session => ({
  id: 'x',
  dayId: 'd1',
  dayIndex: 1,
  dayName: 'Día',
  start: 0,
  end: null,
  exercises,
});

describe('la serie que toca', () => {
  it('es la primera cuando no se ha hecho ninguna', () => {
    expect(currentSet(session([lift('a', [set(null), set(null)])]))).toEqual({ exIdx: 0, setIdx: 0 });
  });

  it('va detrás de la última marcada, no de la primera vacía', () => {
    /* La prensa estaba ocupada: se empezó por el segundo ejercicio. */
    const s = session([lift('a', [set(null), set(null)]), lift('b', [set(100), set(null)])]);
    expect(currentSet(s)).toEqual({ exIdx: 1, setIdx: 1 });
  });

  it('al acabar el último ejercicio vuelve a los que se dejaron atrás', () => {
    const s = session([lift('a', [set(null)]), lift('b', [set(100), set(200)])]);
    expect(currentSet(s)).toEqual({ exIdx: 0, setIdx: 0 });
  });

  it('la que se ha quedado con un brazo hecho va antes que ninguna', () => {
    const s = session([
      lift('a', [set(null)]),
      lift('b', [set(100), set(null, { sideDone: 'izq' }), set(null)]),
      lift('c', [set(300), set(null)]),
    ]);
    expect(currentSet(s)).toEqual({ exIdx: 1, setIdx: 1 });
  });

  it('no propone las de un ejercicio saltado, ni nada cuando están todas', () => {
    const s = session([lift('a', [set(100)]), lift('b', [set(null)], { skipped: true })]);
    expect(currentSet(s)).toBeNull();
    expect(nextSet(session([]))).toBeNull();
  });

  it('la última marcada lo es por la hora, no por el sitio', () => {
    const s = session([lift('a', [set(500), set(300)]), lift('b', [set(400)])]);
    expect(lastDone(s)).toEqual({ exIdx: 0, setIdx: 0 });
    expect(lastDone(session([lift('a', [set(null)])]))).toBeNull();
  });
});

describe('un lado y el otro', () => {
  it('habla de brazos o de piernas según lo que trabaje', () => {
    const remo = lift('remo', [], {}, 'espalda');
    const femoral = lift('femoral', [], {}, 'femoral');
    expect([limbs(remo), limbs(femoral)]).toEqual(['brazos', 'piernas']);
    expect(sideName(remo, 'izq')).toBe('brazo izquierdo');
    expect(sideName(femoral, 'der')).toBe('pierna derecha');
  });

  it('empieza por el izquierdo, y después falta el que no se ha hecho', () => {
    expect(pendingSide(set(null))).toBe('izq');
    expect(pendingSide(set(null, { sideDone: 'izq' }))).toBe('der');
    expect(pendingSide(set(null, { sideDone: 'der' }))).toBe('izq');
  });

  it('los unilaterales van por lados sin tener que decirlo, y lo elegido a mano manda', () => {
    expect(bySides(lift('gironda-uni', []))).toBe(true);
    expect(bySides(lift('extension-triceps', []))).toBe(true);
    expect(bySides(lift('remo-t', []))).toBe(false);
    expect(bySides(lift('gironda-uni', [], { perSide: false }))).toBe(false);
    expect(bySides(lift('remo-t', [], { perSide: true }))).toBe(true);
  });
});

describe('cuánto llevas', () => {
  it('lo saltado deja de contar para el total', () => {
    const s = session([lift('a', [set(1), set(2), set(null)]), lift('b', [set(null), set(null)], { skipped: true })]);
    expect(progressOf(s)).toMatchObject({ done: 2, total: 3 });
    expect(progressOf(session([])).pct).toBe(0);
  });

  it('el descanso medio solo mira las series que lo tienen', () => {
    const s = session([lift('a', [set(1), set(2, { restSec: 120 }), set(3, { restSec: 180 })])]);
    expect(averageRest(s)).toBe(150);
    expect(averageRest(session([lift('a', [set(1)])]))).toBeNull();
  });
});
