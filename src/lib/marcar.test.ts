import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoggedSet, Session } from './types';

/* Marcar una serie es el gesto que más se repite en la app, y lo que escribe
   se queda en el histórico. Estas pruebas dicen exactamente qué escribe. */

let app: typeof import('./actions') & typeof import('./storage');

beforeEach(async () => {
  vi.resetModules();
  vi.unstubAllGlobals();
  app = { ...(await import('./storage')), ...(await import('./actions')) };
});

const DAY = 86_400_000;
const NOW = Date.now();

const set = (weight: number, reps: number, extra: Partial<LoggedSet> = {}): LoggedSet => ({
  id: `${weight}-${reps}-${Math.random()}`,
  weight,
  reps,
  rir: 1,
  restSec: 150,
  at: 1,
  done: true,
  ...extra,
});

const past = (id: string, dayId: string, daysAgo: number, exercises: Record<string, LoggedSet[]>): Session => ({
  id,
  routineId: dayId.startsWith('p') ? 'pueblo' : 'principal',
  dayId,
  dayIndex: 1,
  dayName: 'x',
  start: NOW - daysAgo * DAY,
  end: NOW - daysAgo * DAY + 3600_000,
  exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({
    exerciseId,
    name: exerciseId,
    muscles: [{ muscle: 'espalda', share: 1 }],
    loadKind: 'peso',
    repRange: [6, 10],
    sets,
    skipped: false,
  })),
});

const at = (id: string) => app.getStore().active!.exercises.findIndex((e) => e.exerciseId === id);
const sets = (id: string) => app.getStore().active!.exercises[at(id)]!.sets;

describe('marcar rellena con el ciclo anterior', () => {
  it('usa el mismo día del ciclo pasado, no la última vez del ejercicio', () => {
    app.addSessions([
      past('d5', 'd5', 2, { 'gironda-uni': [set(30, 9), set(30, 8)] }),
      past('d1', 'd1', 8, { 'gironda-uni': [set(25, 10), set(24, 9)] }),
    ]);
    app.startSession('d1');
    const i = at('gironda-uni');
    expect(app.markSet(i, 0, null)).toBe(true);
    expect(app.markSet(i, 1, 200)).toBe(true);
    expect(sets('gironda-uni').map((s) => [s.weight, s.reps, s.done])).toEqual([
      [25, 10, true],
      [24, 9, true],
    ]);
  });

  it('cada serie coge la suya, y a las que sobran les vale la última', () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8)] })]);
    app.startSession('d1');
    app.markSet(at('remo-t'), 0, null);
    app.markSet(at('remo-t'), 1, 150);
    expect(sets('remo-t').map((s) => [s.weight, s.reps])).toEqual([
      [50, 8],
      [50, 8],
    ]);
  });

  it('lo que escribes tú manda; solo se rellena el hueco', () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8), set(50, 7)] })]);
    app.startSession('d1');
    const i = at('remo-t');
    app.patchSet(i, 0, { weight: 52.5 });
    app.patchSet(i, 1, { reps: 10 });
    app.markSet(i, 0, null);
    app.markSet(i, 1, 150);
    expect(sets('remo-t').map((s) => [s.weight, s.reps])).toEqual([
      [52.5, 8],
      [50, 10],
    ]);
  });

  it('si el ciclo pasado te lo saltaste, mira el anterior a ese', () => {
    app.addSessions([
      past('nuevo', 'd1', 8, { 'jalon-cerrado': [set(60, 8)] }),
      past('viejo', 'd1', 18, { 'remo-t': [set(45, 9)] }),
      past('otro-dia', 'd5', 3, { 'remo-t': [set(99, 9)] }),
    ]);
    app.startSession('d1');
    app.markSet(at('remo-t'), 0, null);
    expect(sets('remo-t')[0]).toMatchObject({ weight: 45, reps: 9 });
  });

  it('el pueblo se rellena con el pueblo', () => {
    app.addSessions([
      past('casa', 'd5', 1, { 'jalon-pecho': [set(70, 8)] }),
      past('pueblo', 'p1', 30, { 'jalon-pecho': [set(55, 10)] }),
    ]);
    app.startSession('p1');
    app.markSet(at('jalon-pecho'), 0, null);
    expect(sets('jalon-pecho')[0]).toMatchObject({ weight: 55, reps: 10 });
  });

  it('sin nada con que rellenar no marca una serie vacía', () => {
    app.startSession('p4');
    expect(app.markSet(at('jaca'), 0, null)).toBe(false);
    expect(sets('jaca')[0]?.done).toBe(false);
  });

  it('la primera vez con un ejercicio, la segunda serie copia la primera', () => {
    app.startSession('p4');
    const i = at('jaca');
    app.patchSet(i, 0, { weight: 60, reps: 8 });
    app.markSet(i, 0, null);
    expect(app.markSet(i, 1, 200)).toBe(true);
    expect(sets('jaca')[1]).toMatchObject({ weight: 60, reps: 8, done: true });
  });
});

describe('marcar lo que queda', () => {
  const ready = () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8), set(50, 7), set(47.5, 8)] })]);
    app.startSession('d1');
    return at('remo-t');
  };

  it('escribe cada serie con la suya y deja las que ya estaban', () => {
    const i = ready();
    app.patchSet(i, 0, { weight: 52.5, reps: 6 });
    app.markSet(i, 0, null);
    expect(app.markRemaining(i, 140)).toBe(sets('remo-t').length - 1);
    expect(sets('remo-t').map((s) => [s.weight, s.reps, s.done])).toEqual([
      [52.5, 6, true],
      [50, 7, true],
      [47.5, 8, true],
    ].slice(0, sets('remo-t').length));
  });

  it('el reloj solo midió la primera: las demás son un olvido, tres minutos', () => {
    const i = ready();
    app.addSet(i);
    app.markSet(i, 0, null);
    app.markRemaining(i, 140);
    const [, second, third] = sets('remo-t');
    expect(second).toMatchObject({ restSec: 140 });
    expect(second?.restFrom).toBeUndefined();
    expect(third).toMatchObject({ restSec: 180, restFrom: 'auto' });
  });

  it('no marca nada si no hay de dónde copiar', () => {
    app.startSession('p4');
    expect(app.markRemaining(at('jaca'), 100)).toBe(0);
    expect(sets('jaca').some((s) => s.done)).toBe(false);
  });

  it('se puede deshacer entero', () => {
    const i = ready();
    const before = app.getStore().active!.exercises[i]!;
    app.markRemaining(i, 140);
    app.restoreExercise(i, before);
    expect(app.getStore().active!.exercises[i]).toEqual(before);
    /* Si mientras tanto se ha movido, no pisa al que ocupe su sitio. */
    app.moveExerciseInSession(i, i + 1);
    const other = app.getStore().active!.exercises[i]!;
    app.restoreExercise(i, before);
    expect(app.getStore().active!.exercises[i]).toEqual(other);
  });

  it('sabe antes de marcar si va a poder', () => {
    expect(app.canMark(ready(), 0)).toBe(true);
    app.discardSession();
    app.startSession('p4');
    const nueva = at('jaca');
    expect(app.canMark(nueva, 0)).toBe(false);
    app.patchSet(nueva, 0, { reps: 10 });
    expect(app.canMark(nueva, 0)).toBe(true);
    expect(app.canMark(99, 0)).toBe(false);
  });
});

describe('descansos', () => {
  it('menos de un minuto cuenta como tres y guarda lo medido', () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8), set(50, 8)] })]);
    app.startSession('d1');
    const i = at('remo-t');
    app.markSet(i, 0, null);
    app.markSet(i, 1, 4);
    expect(sets('remo-t')[1]).toMatchObject({ restSec: 180, restFrom: 'auto', restRaw: 4 });
  });

  it('a partir de un minuto se respeta tal cual', () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8), set(50, 8)] })]);
    app.startSession('d1');
    const i = at('remo-t');
    app.markSet(i, 0, null);
    app.markSet(i, 1, 75);
    expect(sets('remo-t')[1]?.restSec).toBe(75);
    expect(sets('remo-t')[1]?.restFrom).toBeUndefined();
  });

  it('lo escrito a mano no lo cambia nadie, aunque sean treinta segundos', () => {
    app.addSessions([past('a', 'd1', 8, { 'remo-t': [set(50, 8), set(50, 8)] })]);
    app.startSession('d1');
    const i = at('remo-t');
    app.markSet(i, 0, null);
    app.setRest(i, 1, 30);
    app.markSet(i, 1, 4);
    expect(sets('remo-t')[1]).toMatchObject({ restSec: 30, restFrom: 'mano' });
    app.updateRestRule({ value: 120 });
    expect(sets('remo-t')[1]?.restSec).toBe(30);
  });

  it('la primera serie del entreno no lleva descanso, empieces por donde empieces', () => {
    app.addSessions([past('a', 'd1', 8, { 'pull-over': [set(20, 10)], 'remo-t': [set(50, 8)] })]);
    app.startSession('d1');
    app.markSet(at('pull-over'), 0, 12);
    expect(sets('pull-over')[0]?.restSec).toBeNull();
    app.markSet(at('remo-t'), 0, 95);
    expect(sets('remo-t')[0]?.restSec).toBe(95);
  });
});

describe('un brazo y luego el otro', () => {
  const ready = () => {
    app.addSessions([
      past('a', 'd1', 8, { 'gironda-uni': [set(25, 10, { right: { weight: 22, reps: 9 } }), set(25, 9)] }),
    ]);
    app.startSession('d1');
    return at('gironda-uni');
  };

  it('rellena cada lado con el suyo', () => {
    const i = ready();
    app.markSet(i, 0, null);
    expect(sets('gironda-uni')[0]).toMatchObject({ weight: 25, reps: 10, right: { weight: 22, reps: 9 } });
  });

  it('si entonces solo se apuntó una cifra, vale para los dos', () => {
    const i = ready();
    app.markSet(i, 1, 150);
    expect(sets('gironda-uni')[1]).toMatchObject({ weight: 25, reps: 9, right: { weight: 25, reps: 9 } });
  });

  it('si hoy cambias el peso de un brazo, el otro lo sigue', () => {
    const i = ready();
    app.patchSet(i, 0, { weight: 27.5 });
    app.markSet(i, 0, null);
    expect(sets('gironda-uni')[0]).toMatchObject({ weight: 27.5, reps: 10, right: { weight: 27.5, reps: 9 } });
  });

  it('salvo que al otro también le hayas puesto el suyo', () => {
    const i = ready();
    app.patchSet(i, 0, { weight: 27.5, right: { weight: 25, reps: 0 } });
    app.markSet(i, 0, null);
    expect(sets('gironda-uni')[0]).toMatchObject({ weight: 27.5, right: { weight: 25, reps: 9 } });
  });

  it('con descanso entre brazos la serie no está hecha hasta el segundo', () => {
    const i = ready();
    app.setSideRest(i, true);
    expect(app.markSide(i, 0, 'izq', null)).toBe(true);
    expect(sets('gironda-uni')[0]).toMatchObject({ sideDone: 'izq', done: false });
    expect(app.markSet(i, 0, null, 35)).toBe(true);
    /* Entre un brazo y otro treinta segundos son normales: aquí no hay olvido
       que corregir. */
    expect(sets('gironda-uni')[0]).toMatchObject({ done: true, sideRestSec: 35, sideDone: null });
  });

  it('cambiar el modo de registro conserva el lado anotado y las series completas', () => {
    const i = ready();
    app.setSideRest(i, true);
    app.markSet(i, 0, null);
    app.markSide(i, 1, 'der', 125);
    app.setPerSide(i, false);
    expect(sets('gironda-uni')[0]?.right).toEqual({ weight: 22, reps: 9 });
    expect(sets('gironda-uni')[1]).toMatchObject({ done: true, weight: 0, reps: 0, right: { weight: 25, reps: 9 } });
  });

  it('se acuerda de la opción para la próxima vez', () => {
    const i = ready();
    app.setSideRest(i, true);
    app.finishSession(null);
    app.startSession('d5');
    expect(app.getStore().active!.exercises[at('gironda-uni')]?.sideRest).toBe(true);
    expect(app.getStore().active!.exercises[at('pull-over')]?.sideRest).toBeUndefined();
  });

  it('terminar con un solo brazo hecho guarda ese brazo', () => {
    const i = ready();
    app.setSideRest(i, true);
    app.markSide(i, 0, 'der', null);
    const id = app.finishSession(4);
    const saved = app.getStore().sessions.find((s) => s.id === id)!;
    expect(saved.exercises[i]?.sets).toHaveLength(1);
    expect(saved.exercises[i]?.sets[0]).toMatchObject({ weight: 0, reps: 0, right: { weight: 22, reps: 9 }, done: true });
  });
});

describe('cerrar y deshacer', () => {
  it('una serie apuntada solo con el derecho no se pierde', () => {
    app.startSession('d1');
    const i = at('gironda-uni');
    app.patchSet(i, 0, { right: { weight: 20, reps: 8 }, done: true });
    const id = app.finishSession(null);
    expect(app.getStore().sessions.find((s) => s.id === id)?.exercises[i]?.sets).toHaveLength(1);
  });

  it('borrar y descartar se pueden deshacer', () => {
    app.addSessions([past('a', 'd1', 8, {}), past('b', 'd2', 6, {})]);
    const gone = app.deleteSession('a')!;
    expect(app.getStore().sessions.map((s) => s.id)).toEqual(['b']);
    app.addSessions([gone]);
    expect(app.getStore().sessions.map((s) => s.id)).toEqual(['b', 'a']);

    app.startSession('d3');
    const before = app.getStore().active;
    const left = app.discardSession()!;
    expect(app.getStore().active).toBeNull();
    app.resumeSession(left);
    expect(app.getStore().active).toBe(before);
  });
});

describe('editar rutinas', () => {
  const pueblo = () => app.getStore().routines.find((r) => r.id === 'pueblo')!;

  it('se puede meter un descanso y volver a quitarlo', () => {
    app.addDay('pueblo', 1, true);
    expect(pueblo().days.map((d) => d.rest)).toEqual([false, false, true, false, false]);
    expect(pueblo().days.map((d) => d.index)).toEqual([1, 2, 3, 4, 5]);
    app.removeDay(pueblo().days[2]!.id);
    expect(pueblo().days.map((d) => d.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('una copia estrena días y no toca la original', () => {
    const id = app.duplicateRoutine('pueblo', 'Verano')!;
    const copia = app.getStore().routines.find((r) => r.id === id)!;
    app.renameDay(copia.days[0]!.id, 'Otra cosa');
    expect(copia.name).toBe('Verano');
    expect(pueblo().days[0]?.name).toBe('Espalda');
    expect(copia.days.some((d) => pueblo().days.some((p) => p.id === d.id))).toBe(false);
  });

  it('una rutina quitada vuelve a su sitio, en uso si lo estaba', () => {
    app.switchRoutine('pueblo');
    const [at, routine] = [app.getStore().routines.findIndex((r) => r.id === 'pueblo'), pueblo()];
    app.duplicateRoutine('principal', 'Copia');
    app.deleteRoutine('pueblo');
    app.restoreRoutine(routine, at, true);
    expect(app.getStore().routines.map((r) => r.name)).toEqual(['Ciclo de 11 días', 'Pueblo', 'Copia']);
    expect(app.getStore().routineId).toBe('pueblo');
  });

  it('deshacer un cambio deja los días como estaban sin repetir la rutina', () => {
    const before = pueblo();
    app.removeDay('p2');
    app.restoreRoutine(before, 1, false);
    expect(pueblo().days.map((d) => d.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(app.getStore().routines).toHaveLength(2);
    expect(app.getStore().routineId).toBe('principal');
  });

  it('quitar la que está en uso deja puesta otra, y nunca se queda sin ninguna', () => {
    app.switchRoutine('pueblo');
    app.deleteRoutine('pueblo');
    expect(app.getStore().routineId).toBe('principal');
    app.deleteRoutine('principal');
    expect(app.getStore().routines).toHaveLength(1);
  });
});
