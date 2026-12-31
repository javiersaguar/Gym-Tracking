import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyse } from './analysis';
import { muscleProgress } from './metrics';
import { muscleStates } from './muscleState';
import { placeOf, samePlace, seedsAt } from './places';
import { referenceFor } from './reference';
import { defaultRoutines, makeExercise, seedReferences } from './routine';
import type { Session } from './types';

/* Lo hecho en un gimnasio no puede salir como marca en el otro, en ningún
   sitio de la app. */

const DAY = 86_400_000;
const NOW = Date.now();
const routines = defaultRoutines();

function session(dayId: string, daysAgo: number, id: string, weight: number, reps = 8, rir: number | null = 1): Session {
  const ex = makeExercise(id, 2);
  const start = NOW - daysAgo * DAY;
  return {
    id: `${dayId}-${daysAgo}`,
    routineId: dayId.startsWith('p') ? 'pueblo' : 'principal',
    dayId,
    dayIndex: 1,
    dayName: dayId,
    start,
    end: start + 3_600_000,
    exercises: [
      {
        exerciseId: id,
        name: ex.name,
        muscles: ex.muscles,
        loadKind: ex.loadKind,
        repRange: ex.repRange,
        skipped: false,
        sets: [0, 1].map((i) => ({ id: `${dayId}${daysAgo}${i}`, weight, reps, rir, restSec: 180, at: start + i, done: true })),
      },
    ],
  };
}

describe('marcas por gimnasio', () => {
  const village = session('p1', 2, 'jalon-pecho', 90);
  const gym = session('d5', 9, 'jalon-pecho', 60);
  const store = { sessions: [village, gym], routines, seedRefs: seedReferences() };

  it('propone lo de otro día del mismo gimnasio, aunque en el otro sea más reciente', () => {
    const ref = referenceFor(store, 'jalon-pecho', { dayId: 'd1', routineId: 'principal' });
    expect(ref).toMatchObject({ source: 'otro', at: gym.start });
    expect(ref?.sets[0]?.weight).toBe(60);
  });

  it('la primera vez en el otro gimnasio no propone nada', () => {
    const only = { ...store, sessions: [gym] };
    expect(referenceFor(only, 'jalon-pecho', { dayId: 'p1', routineId: 'pueblo' })).toBeNull();
    expect(referenceFor({ ...store, sessions: [village] }, 'jalon-pecho', { dayId: 'd5' })).toBeNull();
  });

  it('las marcas de la hoja son solo del gimnasio de siempre', () => {
    const empty = { ...store, sessions: [] };
    expect(referenceFor(empty, 'remo-t', { dayId: 'd1' })?.source).toBe('hoja');
    expect(referenceFor(empty, 'remo-t', { dayId: 'p1', routineId: 'pueblo' })).toBeNull();
    expect(seedsAt(store, 'Pueblo')).toEqual({});
  });

  it('el análisis no mezcla récords ni comparaciones, pero sí cuenta los días sin entrenar', () => {
    const today = session('d5', 0, 'jalon-pecho', 65);
    const a = analyse(today, [village, gym], {}, 2.5, routines);
    expect(a.prs).toHaveLength(1);
    expect(a.exercises[0]?.against?.at).toBe(gym.start);
    expect(a.notes.some((n) => n.text.includes('días desde el entreno anterior'))).toBe(false);

    const first = analyse(session('p1', 0, 'jalon-pecho', 95), [gym], store.seedRefs, 2.5, routines);
    expect(first.verdict).toBe('primera');
    expect(first.prs).toHaveLength(0);
    expect(first.exercises[0]?.against).toBeNull();
  });

  it('el mapa compara dentro de cada gimnasio y suma el trabajo de los dos', () => {
    const now = session('d5', 0, 'jalon-pecho', 60);
    const all = [now, village, gym];
    const back = muscleStates(all, 30, NOW, routines).find((m) => m.muscle === 'espalda')!;
    expect(back.sets).toBeCloseTo(6);
    const same = muscleProgress(now, samePlace([village, gym], now, routines)).find((m) => m.muscle === 'espalda')!;
    expect(same.index).toBe(100);
    expect(back.components.find((c) => c.key === 'progreso')?.score).toBe(
      muscleStates([now, gym], 30, NOW, routines).find((m) => m.muscle === 'espalda')!.components.find((c) => c.key === 'progreso')?.score,
    );
  });

  it('una copia de la rutina sigue en su gimnasio y borrar la original no junta los dos', () => {
    const copy = { ...routines[1]!, id: 'r-copia' };
    expect(placeOf({ routineId: 'r-copia' }, [...routines, copy])).toBe('Pueblo');
    expect(placeOf(village, [routines[0]!])).toBe('Pueblo');
    expect(placeOf(gym, [routines[1]!])).toBe('Gimnasio');
    expect(placeOf({}, [])).toBe('Gimnasio');
  });

  it('con repeticiones de sobra sube una placa, o dos saltos si son discos', () => {
    const advice = (id: string, weight: number, day = 'd1') =>
      analyse(session(day, 0, id, weight, 10, 3), [], {}, 2.5, routines).exercises[0]?.advice.text.replaceAll('\u00a0', ' ');
    expect(advice('jalon-pecho', 68)).toContain('Sube a 77 kg');
    expect(advice('laterales-maquina', 14, 'p2')).toContain('Sube a 18 kg');
    expect(advice('prensa', 190, 'd3')).toContain('Sube a 195 kg');
    expect(advice('jaca', 100, 'p4')).toContain('Sube a 105 kg');
  });
});

describe('al marcar', () => {
  let app: typeof import('./actions') & typeof import('./storage');
  beforeEach(async () => {
    vi.resetModules();
    app = { ...(await import('./storage')), ...(await import('./actions')) };
  });

  it('no rellena en el pueblo con los kilos del gimnasio', () => {
    app.addSessions([session('d5', 3, 'jalon-pecho', 60)]);
    app.startSession('p1');
    const i = app.getStore().active!.exercises.findIndex((e) => e.exerciseId === 'jalon-pecho');
    expect(app.canMark(i, 0)).toBe(false);
    expect(app.markSet(i, 0, null)).toBe(false);
    app.patchSet(i, 0, { weight: 50, reps: 9 });
    expect(app.markSet(i, 0, null)).toBe(true);
    expect(app.markSet(i, 1, 200)).toBe(true);
    expect(app.getStore().active!.exercises[i]!.sets[1]).toMatchObject({ weight: 50, reps: 9 });
  });
});
