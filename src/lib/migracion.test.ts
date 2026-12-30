import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, Store } from './types';

/* Actualizar la app no puede llevarse por delante un histórico. Aquí se simula
   un móvil con los datos de la versión anterior, se abre la nueva y se mira el
   disco: lo viejo tiene que seguir byte a byte donde estaba, y lo nuevo tiene
   que tener dentro cada serie. */

const NEW = 'gym-tracking:v3';
const ACTIVE = 'gym-tracking:v3:entreno';
const OLD = 'gym-tracking:v1';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

let disk: ReturnType<typeof fakeStorage>;
let opened: { flushNow: () => void }[] = [];

/** Abrir la app: cargar los módulos de cero con lo que haya en el disco. */
async function open() {
  vi.resetModules();
  const [storage, actions] = await Promise.all([import('./storage'), import('./actions')]);
  opened.push(storage);
  return { ...storage, actions };
}

const set = (id: string, weight: number, reps: number, restSec: number | null, extra = {}) => ({
  id,
  weight,
  reps,
  rir: 1,
  restSec,
  at: 5000,
  done: true,
  ...extra,
});

const ejercicio = (exerciseId: string, sets: unknown[]) => ({
  exerciseId,
  name: exerciseId,
  muscles: [{ muscle: 'espalda', share: 1 }],
  loadKind: 'peso',
  repRange: [6, 10],
  skipped: false,
  sets,
});

const dia = (index: number, rest: boolean, exercises: unknown[] = []) => ({
  id: `d${index}`,
  index,
  name: rest ? 'Descanso' : `Día ${index}`,
  short: rest ? 'Off' : 'Tirón',
  rest,
  exercises,
});

const press = (id: string, plannedSets: number) => ({
  id,
  name: id,
  muscles: [{ muscle: 'pecho', share: 1 }],
  loadKind: 'peso',
  plannedSets,
  repRange: [5, 8],
});

const sesion = (id: string, dayId: string, start: number, exercises: unknown[]) => ({
  id,
  dayId,
  dayIndex: Number(dayId.slice(1)),
  dayName: `Día ${dayId.slice(1)}`,
  start,
  end: start + 3600_000,
  feel: 4,
  note: `nota de ${id}`,
  exercises,
});

/** Un almacén como los que dejaba la versión anterior, con la rutina tocada a
 *  mano: otra cantidad de series y un ejercicio que no venía de fábrica. */
const viejo = () => ({
  version: 2,
  routine: {
    id: 'ciclo-10',
    name: 'Ciclo de 10 días',
    days: [
      dia(1, false, [press('remo-t', 4)]),
      dia(2, false, [press('press-inclinado', 5), press('hip-thrust-maquina', 1)]),
      dia(3, false, [press('prensa', 2)]),
      dia(4, true),
      dia(5, false, [press('remo-t', 2)]),
      dia(6, false, [press('press-plano-smith', 3)]),
    ],
  },
  sessions: [
    sesion('b', 'd2', 2_000_000, [
      ejercicio('press-inclinado', [set('b1', 32.5, 6, null), set('b2', 32.5, 5, 12), set('b3', 30, 6, 59)]),
    ]),
    sesion('a', 'd1', 1_000_000, [
      ejercicio('gironda-uni', [set('a1', 23, 8, 240, { right: { weight: 21, reps: 7 }, partials: 2 }), set('a2', 23, 7, 60)]),
    ]),
  ],
  active: null as unknown,
  seedRefs: { 'remo-t': [{ weight: 40, reps: 8 }] },
  settings: { weightStep: 1.25, keepAwake: false, backupEvery: 4, lastBackupCount: 1 },
});

const series = (s: Store) => s.sessions.flatMap((x) => x.exercises.flatMap((e) => e.sets));

/* El guardado espera 120 ms para agrupar. Si uno se queda a medias, cae en el
   disco de la prueba siguiente y la hace fallar solo a veces. */
afterEach(() => {
  for (const app of opened) app.flushNow();
  opened = [];
});

beforeEach(() => {
  disk = fakeStorage();
  vi.stubGlobal('localStorage', disk);
  vi.stubGlobal('sessionStorage', fakeStorage());
});

describe('pasar de la versión anterior', () => {
  it('lo que había se queda en su sitio, sin cambiar una letra', async () => {
    const antes = JSON.stringify(viejo());
    disk.setItem(OLD, antes);
    const app = await open();
    app.actions.updateSettings({ weightStep: 5 });
    app.flushNow();
    expect(disk.getItem(OLD)).toBe(antes);
  });

  it('llegan todas las sesiones con sus series, notas y sensaciones', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const store = (await open()).getStore();
    expect(store.sessions.map((s) => s.id)).toEqual(['b', 'a']);
    expect(store.sessions.map((s) => s.note)).toEqual(['nota de b', 'nota de a']);
    expect(series(store).map((s) => [s.id, s.weight, s.reps, s.rir])).toEqual([
      ['b1', 32.5, 6, 1],
      ['b2', 32.5, 5, 1],
      ['b3', 30, 6, 1],
      ['a1', 23, 8, 1],
      ['a2', 23, 7, 1],
    ]);
    expect(series(store)[3]).toMatchObject({ right: { weight: 21, reps: 7 }, partials: 2 });
  });

  it('y quedan escritas ya en la clave nueva, sin esperar a tocar nada', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    await open();
    const saved = JSON.parse(disk.getItem(NEW) as string) as Store;
    expect(saved.version).toBe(4);
    expect(saved.sessions).toHaveLength(2);
  });

  it('guarda también una rutina personalizada aunque aún no haya entrenos', async () => {
    disk.setItem(OLD, JSON.stringify({ ...viejo(), sessions: [] }));
    await open();
    const saved = JSON.parse(disk.getItem(NEW)!) as Store;
    expect(saved.routines[0]?.days[0]?.exercises[0]?.plannedSets).toBe(4);
    expect(saved.settings.weightStep).toBe(1.25);
  });

  it('los ajustes tuyos siguen y los nuevos entran por defecto', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const { settings } = (await open()).getStore();
    expect(settings).toMatchObject({ weightStep: 1.25, keepAwake: false, backupEvery: 4, lastBackupCount: 1 });
    expect(settings.restRule).toEqual({ on: true, below: 60, value: 180 });
  });

  it('un descanso de menos de un minuto pasa a tres, y se guarda lo medido', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const [b1, b2, b3, a1, a2] = series((await open()).getStore());
    expect(b1?.restSec).toBeNull();
    expect(b2).toMatchObject({ restSec: 180, restFrom: 'auto', restRaw: 12 });
    expect(b3).toMatchObject({ restSec: 180, restFrom: 'auto', restRaw: 59 });
    expect(a1?.restSec).toBe(240);
    /* Sesenta justos ya son un minuto. */
    expect(a2?.restSec).toBe(60);
    expect(a2?.restFrom).toBeUndefined();
  });

  it('apagar la regla devuelve lo que midió el reloj', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    app.actions.updateRestRule({ on: false });
    expect(series(app.getStore()).map((s) => s.restSec)).toEqual([null, 12, 59, 240, 60]);
    app.actions.updateRestRule({ on: true, value: 120 });
    expect(series(app.getStore()).map((s) => s.restSec)).toEqual([null, 120, 120, 240, 60]);
  });

  it('un entreno a medias sigue a medias', async () => {
    const con = viejo();
    con.active = { ...sesion('ahora', 'd3', 3_000_000, [ejercicio('prensa', [set('x1', 100, 8, 200)])]), end: null };
    disk.setItem(OLD, JSON.stringify(con));
    const app = await open();
    expect(app.getStore().active?.id).toBe('ahora');
    expect(app.getStore().active?.exercises[0]?.sets[0]).toMatchObject({ weight: 100, reps: 8, restSec: 200 });
    expect((JSON.parse(disk.getItem(ACTIVE) as string) as Session).id).toBe('ahora');
  });
});

describe('la rutina que tenías', () => {
  it('cambia los laterales de la rutina antigua, conservando el ejercicio del historial', async () => {
    const data = viejo();
    data.routine.days[1]!.exercises.push(press('laterales-polea', 5));
    data.sessions[0]!.exercises.push(ejercicio('laterales-polea', [set('x', 9, 12, 100)]));
    disk.setItem(OLD, JSON.stringify(data));
    const store = (await open()).getStore();
    expect(store.routines[0]?.days[1]?.exercises[2]).toMatchObject({ id: 'laterales-maquina', plannedSets: 5 });
    expect(store.sessions[0]?.exercises[1]?.exerciseId).toBe('laterales-polea');
  });

  it('actualiza los laterales de v3 solo una vez y respeta los cambios posteriores', async () => {
    const data = (await open()).getStore();
    const day = data.routines[0]!.days[1]!;
    day.exercises[2]!.id = 'laterales-polea';
    day.exercises[2]!.plannedSets = 4;
    disk.setItem(NEW, JSON.stringify({ ...data, version: 3 }));
    const app = await open();
    expect(app.getStore().routines[0]?.days[1]?.exercises[2]).toMatchObject({ id: 'laterales-maquina', plannedSets: 4 });
    expect(JSON.parse(disk.getItem(NEW)!).version).toBe(4);
    app.actions.removeExerciseFromDay(day.id, 2);
    app.actions.addExerciseToDay(day.id, 'laterales-polea', 2);
    app.flushNow();
    expect((await open()).getStore().routines[0]?.days[1]?.exercises.at(-1)?.id).toBe('laterales-polea');
  });

  it('gana un descanso entre el 2 y el 3 sin perder tus cambios', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const [main] = (await open()).getStore().routines;
    expect(main?.days.map((d) => d.id)).toEqual(['d1', 'd2', 'd2b', 'd3', 'd4', 'd5', 'd6']);
    expect(main?.days.map((d) => d.index)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(main?.days[2]?.rest).toBe(true);
    expect(main?.name).toBe('Ciclo de 7 días');
    expect(main?.days[0]?.exercises[0]?.plannedSets).toBe(4);
    expect(main?.days[1]?.exercises[1]?.id).toBe('hip-thrust-maquina');
  });

  it('el primer press pasa a multipower con las series que tuviera', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const [main] = (await open()).getStore().routines;
    const d2 = main?.days.find((d) => d.id === 'd2');
    expect(d2?.exercises[0]).toMatchObject({ id: 'press-inclinado-smith', plannedSets: 5 });
    expect(main?.days.find((d) => d.id === 'd6')?.exercises[0]?.id).toBe('press-plano-smith');
  });

  it('se añade la del pueblo y la de siempre queda puesta', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const store = (await open()).getStore();
    expect(store.routines.map((r) => r.id)).toEqual(['principal', 'pueblo']);
    expect(store.routineId).toBe('principal');
  });

  it('abrir la app diez veces no añade diez descansos', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    for (let i = 0; i < 3; i++) (await open()).flushNow();
    const [main] = (await open()).getStore().routines;
    expect(main?.days.filter((d) => d.rest)).toHaveLength(2);
  });
});

describe('las dos versiones a la vez', () => {
  it('un entreno apuntado después con la antigua también llega', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    app.flushNow();

    const otra = viejo();
    otra.sessions.unshift(sesion('tarde', 'd5', Date.now() + 60_000, [ejercicio('remo-t', [set('t1', 45, 8, 200)])]));
    disk.setItem(OLD, JSON.stringify(otra));

    const ids = (await open()).getStore().sessions.map((s) => s.id);
    expect(ids).toEqual(['tarde', 'b', 'a']);
  });

  it('un entreno borrado en la nueva no resucita', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    app.actions.deleteSession('a');
    app.flushNow();
    /* La antigua cambia por cualquier otra cosa: sigue llevando el borrado. */
    disk.setItem(OLD, JSON.stringify({ ...viejo(), settings: {} }));
    expect((await open()).getStore().sessions.map((s) => s.id)).toEqual(['b']);
  });

  it('borrar todo no vuelve a traer lo antiguo', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    app.resetAll();
    expect((await open()).getStore().sessions).toEqual([]);
  });
});

describe('cuando algo va mal', () => {
  it('con la clave nueva rota se rescata lo de la antigua', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    disk.setItem(NEW, '{"version":3,"sessions":[{');
    const store = (await open()).getStore();
    expect(store.sessions).toHaveLength(2);
    const aparte = Array.from({ length: disk.length }, (_, i) => disk.key(i)).filter((k) => k?.includes('corrupto'));
    expect(aparte).toHaveLength(1);
  });

  it('si el navegador bloquea el almacenamiento, se puede entrenar en memoria y se avisa', async () => {
    const blocked = () => { throw new Error('SecurityError'); };
    vi.stubGlobal('localStorage', { ...disk, getItem: blocked, setItem: blocked });
    const app = await open();
    app.actions.startSession('d1');
    app.flushNow();
    expect(app.getStore().active?.dayId).toBe('d1');
    expect(app.saveFailed()).toBe(true);
  });

  it('sin sitio para guardar no se pierde el entreno, y se avisa', async () => {
    const app = await open();
    app.actions.startSession('d1');
    vi.stubGlobal('localStorage', {
      ...disk,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    app.flushNow();
    expect(app.saveFailed()).toBe(true);
    expect(app.getStore().active).not.toBeNull();
  });

  it('empezar un entreno nada más instalar sobrevive a cerrar la app', async () => {
    const app = await open();
    app.actions.startSession('p1');
    app.flushNow();
    const active = (await open()).getStore().active;
    expect(active?.dayId).toBe('p1');
    expect(active?.routineId).toBe('pueblo');
  });
});

describe('copias descargadas', () => {
  it('una copia de la versión anterior se puede importar', async () => {
    const app = await open();
    const res = app.importJson(JSON.stringify(viejo()));
    expect(res).toEqual({ ok: true, sessions: 2 });
    expect(app.getStore().routines).toHaveLength(2);
    expect(app.getStore().sessions[0]?.routineId).toBe('principal');
  });

  it('una de la nueva vuelve idéntica', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    app.actions.switchRoutine('pueblo');
    const copia = app.exportJson();
    app.resetAll();
    expect(app.importJson(copia).ok).toBe(true);
    expect(app.exportJson()).toBe(copia);
  });

  it('un archivo cualquiera se rechaza sin tocar nada', async () => {
    disk.setItem(OLD, JSON.stringify(viejo()));
    const app = await open();
    for (const raw of ['hola', '{}', '{"sessions":5}', '[]', 'null']) expect(app.importJson(raw).ok).toBe(false);
    expect(app.getStore().sessions).toHaveLength(2);
  });
});
