import { describe, expect, it } from 'vitest';
import { analyse, indexTone, restStory } from './analysis';
import { cycleState } from './actions';
import { CATALOG_IDS, defaultRoutine, defaultRoutines, MAIN_ROUTINE, seedReferences, villageRoutine } from './routine';
import { DEFAULT_SETTINGS } from './storage';
import type { LoggedExercise, LoggedSet, Session, Store } from './types';

let counter = 0;
function set(weight: number, reps: number, restSec: number | null = 120, rir: number | null = null): LoggedSet {
  counter += 1;
  return { id: `s${counter}`, weight, reps, restSec, at: 0, done: true, rir };
}

function exercise(id: string, sets: LoggedSet[], repRange: [number, number] = [6, 10]): LoggedExercise {
  return {
    exerciseId: id,
    name: id,
    muscles: [{ muscle: 'espalda', share: 1 }],
    loadKind: 'peso',
    repRange,
    sets,
    skipped: false,
  };
}

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 12, 10, 0, 0);

function session(id: string, start: number, exercises: LoggedExercise[]): Session {
  return { id, dayId: 'd1', dayIndex: 1, dayName: 'Espalda y bíceps', start, end: start + 3600_000, exercises };
}

function store(partial: Partial<Store> = {}): Store {
  return {
    version: 4,
    routines: defaultRoutines(),
    routineId: MAIN_ROUTINE,
    prefs: {},
    sessions: [],
    active: null,
    seedRefs: seedReferences(),
    settings: { ...DEFAULT_SETTINGS },
    ...partial,
  };
}

describe('consejo del próximo entreno', () => {
  const advice = (sets: LoggedSet[], range: [number, number] = [6, 10]) =>
    analyse(session('hoy', T0, [exercise('remo', sets, range)]), [], {}, 2.5).exercises[0]?.advice;

  it('propone la siguiente placa de cada máquina, también en el jalón', () => {
    const data = session('hoy', T0, [
      exercise('jalon-cerrado', [set(68, 10)]),
      exercise('laterales-maquina', [set(68, 10)]),
      exercise('jalon-pecho', [set(77, 4)]),
    ]);
    const result = analyse(data, [], {}, 2.5);
    expect(result.exercises[0]?.advice.text).toContain('77');
    expect(result.exercises[1]?.advice.text).toContain('70,5');
    const village = analyse({ ...data, routineId: 'pueblo' }, [], {}, 2.5);
    expect(village.exercises[1]?.advice.text).toContain('73');
    expect(result.exercises[2]?.advice.text).toContain('68');
  });

  it('manda subir peso cuando todas las series cierran el rango', () => {
    const a = advice([set(40, 10), set(40, 10)]);
    expect(a?.move).toBe('sube');
    expect(a?.text).toContain('42,5');
  });

  it('manda bajar cuando alguna serie se queda corta', () => {
    const a = advice([set(40, 8), set(40, 4)]);
    expect(a?.move).toBe('baja');
    expect(a?.text).toContain('37,5');
  });

  it('manda mantener y buscar una repetición más dentro del rango', () => {
    const a = advice([set(40, 8), set(40, 7)]);
    expect(a?.move).toBe('mantiene');
    expect(a?.text).toContain('9');
  });

  it('no propone subir por encima del tope del rango', () => {
    const a = advice([set(40, 10), set(40, 10)], [6, 10]);
    expect(a?.text).toContain('6-7');
  });

  it('un RIR aislado no basta para subir el peso en todas las series', () => {
    expect(advice([set(40, 8, 120, 4), set(40, 8)])?.move).toBe('mantiene');
  });

  it('manda subir si ni la serie más dura bajó de RIR 3', () => {
    const a = advice([set(40, 8, 120, 3), set(40, 8, 120, 4)]);
    expect(a?.move).toBe('sube');
    expect(a?.text).toContain('RIR');
  });
});

describe('veredicto', () => {
  const previa = (id: string, start: number) => session(id, start, [exercise('remo', [set(40, 8), set(40, 8)])]);

  it('un récord manda sobre cualquier otro veredicto', () => {
    const a = analyse(session('hoy', T0, [exercise('remo', [set(60, 8)])]), [previa('h1', T0 - DAY)]);
    expect(a.verdict).toBe('record');
    expect(a.prs).toHaveLength(1);
    expect(a.headline).toContain('Récord');
  });

  it('sin histórico, la sesión es la referencia', () => {
    expect(analyse(previa('hoy', T0), []).verdict).toBe('primera');
  });

  it('repetir la sesión anterior se lee como sostenida', () => {
    const a = analyse(previa('hoy', T0), [previa('h1', T0 - DAY), previa('h2', T0 - 2 * DAY)]);
    expect(a.verdict).toBe('sostenido');
    expect(a.index).toBe(100);
  });

  it('perder carga sin batir nada se lee como bajón', () => {
    const flojo = session('hoy', T0, [exercise('remo', [set(25, 6), set(25, 6)])]);
    const a = analyse(flojo, [previa('h1', T0 - DAY), previa('h2', T0 - 2 * DAY)]);
    expect(a.verdict).toBe('bajon');
  });
});

describe('con qué se compara cada ejercicio', () => {
  const day = (id: string, dayId: string, daysAgo: number, reps: number) => ({
    ...session(id, T0 - daysAgo * DAY, [exercise('remo', [set(40, reps)])]),
    dayId,
  });
  const against = (history: Session[]) =>
    analyse({ ...session('hoy', T0, [exercise('remo', [set(40, 10)])]), dayId: 'd5' }, history).exercises[0]?.against;

  it('con el mismo día del ciclo, aunque lo hayas hecho después otro día', () => {
    expect(against([day('ayer', 'd1', 2, 12), day('ciclo', 'd5', 9, 8)])).toMatchObject({ sameDay: true, at: T0 - 9 * DAY });
  });

  it('y si ese día no se ha hecho nunca, con la última vez, diciéndolo', () => {
    expect(against([day('ayer', 'd1', 2, 12), day('antes', 'd1', 9, 8)])).toMatchObject({ sameDay: false, at: T0 - 2 * DAY });
    expect(against([])).toBeNull();
  });
});

describe('avisos', () => {
  it('señala la caída fuerte entre la primera y la última serie', () => {
    const a = analyse(session('hoy', T0, [exercise('remo', [set(40, 10), set(40, 4)])]), []);
    expect(a.notes.some((n) => n.kind === 'watch' && /más de un 40\s%/.test(n.text))).toBe(true);
  });

  it('evita avisos de caída al cambiar el peso o mantener las repeticiones totales entre lados', () => {
    const first = { ...set(20, 10), right: { weight: 20, reps: 4 } };
    const last = { ...set(20, 4), right: { weight: 20, reps: 10 } };
    const a = analyse(session('hoy', T0, [exercise('remo', [set(40, 10), set(50, 4)]), exercise('gironda', [first, last])]), []);
    expect(a.notes.some((n) => n.text.includes('40'))).toBe(false);
  });

  it('cuenta el rango de descansos cuando fue muy dispar', () => {
    const ex = exercise('remo', [set(40, 8, 45), set(40, 8, 300), set(40, 7, 60), set(40, 7, 280)]);
    const a = analyse(session('hoy', T0, [ex]), []);
    expect(a.notes.some((n) => n.text.includes('descansos fueron de'))).toBe(true);
  });

  it('separa el descanso de la mejora real al comparar', () => {
    const previa = session('h1', T0 - DAY, [exercise('remo', [set(40, 8, 90, 0), set(40, 8, 90, 0)])]);
    /* Mismo trabajo, el doble de descanso y al fallo: el descanso explica
       la diferencia y hay que decirlo con esas palabras. */
    const hoy = session('hoy', T0, [exercise('remo', [set(40, 8, 240, 0), set(40, 8, 240, 0)])]);
    const a = analyse(hoy, [previa]);
    expect(a.attribution).not.toBeNull();
    expect(restStory(a.attribution as NonNullable<typeof a.attribution>)?.text).toContain('descansar');
  });

  it('en un unilateral manda el brazo que se queda más corto', () => {
    const lados = (reps: number, right: number) => ({ ...set(20, reps), right: { weight: 20, reps: right } });
    const consejo = (sets: LoggedSet[]) =>
      analyse(session('hoy', T0, [exercise('gironda', sets)]), [], {}, 2.5).exercises[0]?.advice;
    expect(consejo([lados(10, 10), lados(10, 10)])?.move).toBe('sube');
    expect(consejo([lados(10, 8), lados(10, 8)])?.move).toBe('mantiene');
    expect(consejo([lados(10, 4)])?.move).toBe('baja');
    /* Un lado sin apuntar no es un lado de cero repeticiones. */
    expect(consejo([lados(0, 8)])?.move).toBe('mantiene');
  });

  it('avisa si el RIR medio dice que no se apretó', () => {
    const a = analyse(session('hoy', T0, [exercise('remo', [set(40, 8, 120, 4), set(40, 8, 120, 4)])]), []);
    expect(a.notes.some((n) => n.text.includes('margen'))).toBe(true);
  });

  it('avisa del parón largo desde el entreno anterior', () => {
    const previa = session('h1', T0 - 12 * DAY, [exercise('remo', [set(40, 8)])]);
    const a = analyse(session('hoy', T0, [exercise('remo', [set(40, 8)])]), [previa]);
    expect(a.notes.some((n) => n.text.includes('12 días'))).toBe(true);
  });
});

describe('contar el cambio con palabras', () => {
  const story = (totalPct: number, restPct: number, realPct: number, restDeltaSec: number | null = 40) =>
    restStory({ totalPct, restPct, realPct, restDeltaSec, restShare: 0 });

  it('no cuenta nada cuando no ha cambiado nada', () => {
    expect(story(1, 0, 1)).toBeNull();
  });

  it('mismo volumen descansando más es haber rendido menos', () => {
    const s = story(0, 6, -6);
    expect(s?.kind).toBe('watch');
    expect(s?.text).toMatch(/has rendido un 6\s% menos/);
  });

  it('no llama mejora a lo que solo pone el descanso', () => {
    const s = story(5, 8, -3);
    expect(s?.kind).toBe('watch');
    expect(s?.text).toMatch(/habrías bajado un 3\s%/);
  });

  it('ni caída a lo que solo quita', () => {
    const s = story(-5, -9, 4, -60);
    expect(s?.kind).toBe('good');
    expect(s?.text).toContain('descansar 1:00 menos');
    expect(s?.text).toMatch(/habrías subido un 4\s%/);
  });

  it('subir a pesar de descansar menos vale más', () => {
    expect(story(8, -4, 12, -30)?.text).toMatch(/A igual descanso habría sido un 12\s%/);
  });

  it('con los mismos descansos el cambio es entero tuyo', () => {
    expect(story(8, 0.4, 7.6, 3)?.text).toContain('efecto estimado del descanso');
  });
});

describe('índice con palabras', () => {
  it('nunca deja el color solo', () => {
    expect(indexTone(null).label).toBe('Referencia');
    expect(indexTone(106).label).toBe('Por encima');
    expect(indexTone(100).label).toBe('En línea');
    expect(indexTone(93).label).toBe('Por debajo');
  });
});

describe('posición en el ciclo', () => {
  it('empieza por el día 1 sin histórico', () => {
    expect(cycleState(store()).day.index).toBe(1);
  });

  it('pasa al día siguiente después de entrenar hoy', () => {
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd1', dayIndex: 1 }] });
    const c = cycleState(s, T0 + 3600_000);
    expect(c.day.index).toBe(2);
    expect(c.trainedToday).toBe(true);
  });

  it('entre el pecho y la pierna hay un descanso, y pasa solo', () => {
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd2', dayIndex: 2 }] });
    expect(cycleState(s, T0 + DAY).day.rest).toBe(true);
    expect(cycleState(s, T0 + 2 * DAY).day.id).toBe('d3');
  });

  it('el día de descanso pasa solo, sin marcar nada', () => {
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd3', dayIndex: 3 }] });
    const c = cycleState(s, T0 + DAY);
    expect(c.day.id).toBe('d4');
    expect(c.day.rest).toBe(true);
  });

  it('pasado el descanso, sigue el entreno siguiente', () => {
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd3', dayIndex: 3 }] });
    expect(cycleState(s, T0 + 2 * DAY).day.id).toBe('d5');
  });

  it('un parón largo no salta entrenos: el ciclo espera', () => {
    /* Es el caso de un viaje o una semana de exámenes. Después de la pierna
       solo hay un descanso por medio, así que por muchos días que pasen el
       ciclo se queda esperando y no se pierde ninguna sesión. */
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd3', dayIndex: 3 }] });
    for (const dias of [3, 7, 14, 40]) {
      const c = cycleState(s, T0 + dias * DAY);
      expect(c.day.id, `tras ${dias} días`).toBe('d5');
      expect(c.daysSinceLast).toBe(dias);
    }
  });

  it('los días de descanso solo se gastan de uno en uno', () => {
    /* Del día de brazo al primero hay un descanso en medio. Un solo día de
       calendario no puede cruzarlo y quedarse además en el siguiente. */
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd9', dayIndex: 9 }] });
    expect(cycleState(s, T0 + DAY).day.id).toBe('d10');
    expect(cycleState(s, T0 + DAY).day.rest).toBe(true);
  });

  it('la posición se re-ancla al día que entrenes, no a una cuenta interna', () => {
    /* Si eliges a mano el segundo día de espalda, mañana toca el de pecho. */
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd5', dayIndex: 5 }] });
    expect(cycleState(s, T0 + DAY).day.id).toBe('d6');
  });

  it('da la vuelta al final del ciclo', () => {
    const s = store({ sessions: [{ ...session('a', T0, []), dayId: 'd9', dayIndex: 9 }] });
    expect(cycleState(s, T0 + 2 * DAY).day.index).toBe(1);
  });
});

describe('dos rutinas, dos cuentas', () => {
  const casa = { ...session('casa', T0, []), dayId: 'd5', dayIndex: 6 };
  const pueblo = { ...session('pueblo', T0 + 3 * DAY, []), routineId: 'pueblo', dayId: 'p2', dayIndex: 2 };

  it('la del pueblo empieza por su primer día', () => {
    const c = cycleState(store({ sessions: [casa], routineId: 'pueblo' }), T0 + 3 * DAY);
    expect(c.day.id).toBe('p1');
  });

  it('y sigue por donde se dejó', () => {
    const c = cycleState(store({ sessions: [pueblo, casa], routineId: 'pueblo' }), T0 + 4 * DAY);
    expect(c.day.id).toBe('p3');
  });

  it('lo hecho en el pueblo no mueve el ciclo de siempre', () => {
    const c = cycleState(store({ sessions: [pueblo, casa] }), T0 + 6 * DAY);
    expect(c.day.id).toBe('d6');
    expect(c.lastSession?.id).toBe('pueblo');
  });

  it('haber entrenado hoy cuenta sea la rutina que sea', () => {
    const c = cycleState(store({ sessions: [pueblo, casa] }), T0 + 3 * DAY + 3600_000);
    expect(c.trainedToday).toBe(true);
  });

  it('un día borrado de la rutina no la rompe', () => {
    const raro = { ...session('x', T0, []), dayId: 'ya-no-existe' };
    expect(cycleState(store({ sessions: [raro] }), T0 + DAY).day.id).toBe('d1');
  });
});

describe('rutina sembrada', () => {
  const r = defaultRoutine();

  it('tiene once días con cuatro descansos, uno de ellos entre el 2 y la pierna', () => {
    expect(r.days).toHaveLength(11);
    expect(r.days.filter((d) => d.rest).map((d) => d.index)).toEqual([3, 5, 8, 11]);
    expect(r.days.map((d) => d.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('los tres días con elevaciones laterales usan la máquina', () => {
    const laterals = r.days.flatMap((d) => d.exercises).filter((ex) => ex.id.startsWith('laterales-'));
    expect(laterals.map((ex) => ex.id)).toEqual(Array(3).fill('laterales-maquina'));
  });

  it('el primer press de cada día de pecho es en multipower', () => {
    const push = r.days.filter((d) => d.short === 'Empuje').map((d) => d.exercises[0]?.name);
    expect(push).toEqual(['Press inclinado en multipower', 'Press plano en multipower']);
  });

  it('cada ejercicio reparte exactamente el 100 % del estímulo', () => {
    for (const day of r.days) {
      for (const ex of day.exercises) {
        const total = ex.muscles.reduce((a, m) => a + m.share, 0);
        expect(total).toBeCloseTo(1, 6);
      }
    }
  });

  it('respeta las series de la hoja', () => {
    const dia1 = r.days[0];
    expect(dia1?.exercises.map((e) => e.plannedSets)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(r.days[1]?.exercises.map((e) => e.plannedSets)).toEqual([3, 2, 3, 3, 2]);
    expect(r.days[9]?.exercises.map((e) => e.plannedSets)).toEqual([3, 3, 2, 2, 2]);
  });

  it('comparte el identificador de los ejercicios que se repiten entre días', () => {
    const dia1 = r.days[0]?.exercises.map((e) => e.id) ?? [];
    const dia5 = r.days.find((d) => d.id === 'd5')?.exercises.map((e) => e.id) ?? [];
    expect(dia1).toContain('gironda-uni');
    expect(dia5).toContain('gironda-uni');
  });

  it('las marcas de la hoja apuntan a ejercicios que existen', () => {
    for (const id of Object.keys(seedReferences())) expect(CATALOG_IDS).toContain(id);
  });
});

describe('rutina del pueblo', () => {
  const r = villageRoutine();
  const names = (i: number) => r.days[i]?.exercises.map((e) => e.name);

  it('son cuatro días, en este orden y con estos ejercicios', () => {
    expect(r.days.map((d) => d.name)).toEqual(['Espalda', 'Pecho', 'Brazo', 'Pierna']);
    expect(names(0)).toEqual(['Remo en T', 'Jalón al pecho', 'Gironda unilateral', 'Pull over', 'Curl con barra Z']);
    expect(names(1)).toEqual([
      'Press inclinado en multipower',
      'Press plano en máquina',
      'Elevaciones laterales en máquina',
      'Cruces de poleas con banco',
      'Extensión de tríceps unilateral',
      'Tríceps tras nuca',
    ]);
    expect(names(2)).toEqual([
      'Elevaciones laterales en máquina',
      'Curl con barra Z',
      'Extensión de tríceps unilateral',
      'Hombro posterior',
      'Curl bayesiano',
      'Tríceps tras nuca',
    ]);
    expect(names(3)).toEqual([
      'Sentadilla jaca',
      'Aductor',
      'Gemelo en máquina',
      'Extensión de cuádriceps',
      'Curl femoral',
      'Peso muerto rumano',
    ]);
  });

  it('no comparte ningún día con la otra', () => {
    const main = new Set(defaultRoutine().days.map((d) => d.id));
    expect(r.days.some((d) => main.has(d.id))).toBe(false);
  });
});
