import { describe, expect, it } from 'vitest';
import {
  cycleReview,
  freshness,
  liftTrends,
  RECOVERY_HOURS,
  restBuckets,
  sideGaps,
  trendOf,
  weeklySets,
  weeklyTonnage,
  windowTotals,
} from './insights';
import { placeOf, placesOf, routineOf } from './places';
import { defaultRoutine, defaultRoutines, MAIN_ROUTINE } from './routine';
import type { LoggedExercise, LoggedSet, Session } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Un miércoles a mediodía, hora local. */
const NOW = new Date(2026, 6, 15, 12).getTime();

let n = 0;
function set(weight: number, reps: number, more: Partial<LoggedSet> = {}): LoggedSet {
  n += 1;
  return { id: `s${n}`, weight, reps, restSec: 150, at: 0, done: true, rir: null, ...more };
}

function lift(exerciseId: string, sets: LoggedSet[], muscles: LoggedExercise['muscles'] = [{ muscle: 'pecho', share: 1 }]): LoggedExercise {
  return { exerciseId, name: exerciseId, muscles, loadKind: 'peso', repRange: [6, 10], sets, skipped: false };
}

function session(start: number, exercises: LoggedExercise[], dayId = 'd1', routineId?: string): Session {
  n += 1;
  return { id: `e${n}`, routineId, dayId, dayIndex: 1, dayName: 'Día', start, end: start + HOUR, exercises };
}

const times = (count: number, make: () => LoggedSet) => Array.from({ length: count }, make);

describe('dónde se entrenó', () => {
  const at = (routineId?: string, days = 0) => session(NOW - days * DAY, [], 'd1', routineId);

  it('lo de antes de tener rutinas es del gimnasio', () => {
    expect(placeOf(at(), defaultRoutines())).toBe('Gimnasio');
    expect(placeOf(at('pueblo'), defaultRoutines())).toBe('Pueblo');
  });

  it('una copia comparte sitio con la original: son las mismas máquinas', () => {
    const copia = { ...defaultRoutine(), id: 'r-1', name: 'Verano' };
    expect(placeOf(at('r-1'), [...defaultRoutines(), copia])).toBe('Gimnasio');
  });

  it('sin sitio puesto vale el nombre, y si se borró la rutina se dice', () => {
    const { place: _, ...hotel } = { ...defaultRoutine(), id: 'r-2', name: 'Hotel' };
    expect(placeOf(at('r-2'), [hotel])).toBe('Hotel');
    expect(placeOf(at('borrada'), defaultRoutines())).toBe('Otra rutina');
  });

  it('salen sin repetir y con el último delante', () => {
    expect(placesOf([at('pueblo', 20), at('principal', 3), at('principal', 9), at('pueblo', 30)], defaultRoutines())).toEqual([
      'Gimnasio',
      'Pueblo',
    ]);
    expect(placesOf([], defaultRoutines())).toEqual([]);
  });
});

describe('qué se puede entrenar hoy', () => {
  it('cuenta las horas desde que acabó el entreno y lo que falta para las 48', () => {
    const f = freshness([session(NOW - 25 * HOUR, [lift('press', times(3, () => set(60, 8)))])], NOW);
    const pecho = f.find((x) => x.muscle === 'pecho');
    expect(pecho?.hours).toBeCloseTo(24, 5);
    expect(pecho?.left).toBeCloseTo(RECOVERY_HOURS - 24, 5);
    expect(pecho?.sets).toBe(3);
  });

  it('pasadas 48 horas ya no falta nada', () => {
    const f = freshness([session(NOW - 4 * DAY, [lift('press', times(3, () => set(60, 8)))])], NOW);
    expect(f.find((x) => x.muscle === 'pecho')?.left).toBe(0);
  });

  it('una sola serie de ayuda no cuenta como haberlo entrenado', () => {
    const muscles: LoggedExercise['muscles'] = [{ muscle: 'pecho', share: 0.7 }, { muscle: 'triceps', share: 0.2 }];
    const f = freshness([session(NOW - 5 * HOUR, [lift('press', times(2, () => set(60, 8)), muscles)])], NOW);
    expect(f.find((x) => x.muscle === 'pecho')?.at).not.toBeNull();
    expect(f.find((x) => x.muscle === 'triceps')?.at).toBeNull();
  });

  it('de más reciente a más descansado, y lo que no se ha tocado al final', () => {
    const f = freshness(
      [
        session(NOW - 60 * HOUR, [lift('jaca', times(3, () => set(100, 8)), [{ muscle: 'cuadriceps', share: 1 }])]),
        session(NOW - 10 * HOUR, [lift('press', times(3, () => set(60, 8)))]),
      ],
      NOW,
    );
    expect(f.slice(0, 2).map((x) => x.muscle)).toEqual(['pecho', 'cuadriceps']);
    expect(f.slice(2).every((x) => x.at == null)).toBe(true);
    expect(f).toHaveLength(11);
  });
});

describe('qué ejercicios suben', () => {
  const weekly = (weights: number[]) =>
    weights.map((w, i) => session(NOW - (weights.length - i) * 7 * DAY, [lift('press-plano-smith', [set(w, 8), set(w, 7)])]));

  it('solo llama subida o bajada a lo que pasa del ruido de la propia prueba', () => {
    expect(trendOf(4.1)).toBe('igual');
    expect(trendOf(-4.1)).toBe('igual');
    expect(trendOf(4.3)).toBe('sube');
    expect(trendOf(-4.3)).toBe('baja');
    expect(trendOf(null)).toBe('corto');
  });

  it('mide el cambio dentro de la ventana y pone el nombre del catálogo', () => {
    const [press] = liftTrends(weekly([60, 62.5, 65, 67.5]), 90, {}, NOW);
    expect(press?.name).toBe('Press plano en multipower');
    expect(press?.trend).toBe('sube');
    expect(press?.points).toHaveLength(4);
    expect(press?.best?.weight).toBe(67.5);
  });

  it('con dos entrenos no opina', () => {
    expect(liftTrends(weekly([60, 80]), 90, {}, NOW)[0]?.trend).toBe('corto');
  });

  it('la mejor marca es la de siempre, aunque caiga fuera de la ventana', () => {
    const old = session(NOW - 200 * DAY, [lift('press-plano-smith', [set(90, 8)])]);
    const [press] = liftTrends([old, ...weekly([60, 60, 60])], 90, {}, NOW);
    expect(press?.points).toHaveLength(3);
    expect(press?.best?.weight).toBe(90);
  });
});

describe('este ciclo frente al anterior', () => {
  const routine = defaultRoutine();

  it('compara cada día con la vez anterior de ese mismo día, no con otro', () => {
    const review = cycleReview(
      [
        session(NOW - 12 * DAY, [lift('press', [set(60, 8)])], 'd2'),
        session(NOW - 5 * DAY, [lift('press', [set(90, 8)])], 'd6'),
        session(NOW - DAY, [lift('press', [set(63, 8)])], 'd2'),
      ],
      routine,
    );
    expect(review.days.map((d) => d.day.id)).toEqual(['d2']);
    expect(review.lifts).toHaveLength(1);
    expect(review.lifts[0]?.pct).toBeCloseTo(5, 5);
    expect(review.lifts[0]?.before.weight).toBe(60);
    expect(review.pct).toBeGreaterThan(0);
  });

  it('no mezcla rutinas distintas aunque el día se llame igual', () => {
    const review = cycleReview(
      [session(NOW - 12 * DAY, [lift('press', [set(60, 8)])], 'd2', 'pueblo'), session(NOW - DAY, [lift('press', [set(63, 8)])], 'd2')],
      routine,
    );
    expect(review.days).toHaveLength(0);
    expect(review.pct).toBeNull();
  });

  it('los entrenos sin rutina apuntada son de la principal', () => {
    expect(routineOf(session(NOW, []))).toBe(MAIN_ROUTINE);
    expect(routineOf(session(NOW, [], 'p1', 'pueblo'))).toBe('pueblo');
  });
});

describe('un lado frente al otro', () => {
  const sided = (left: [number, number], right: [number, number]) =>
    session(NOW - DAY, [lift('extension-triceps', [set(left[0], left[1], { right: { weight: right[0], reps: right[1] } })])]);

  it('en positivo gana el derecho y en negativo el izquierdo', () => {
    expect(sideGaps([sided([20, 8], [22, 8])], 90, NOW)[0]?.pct).toBeCloseTo((2 / 22) * 100, 5);
    expect(sideGaps([sided([22, 8], [20, 8])], 90, NOW)[0]?.pct).toBeCloseTo((-2 / 22) * 100, 5);
  });

  it('una diferencia menor que la de un día a otro no se da por buena', () => {
    expect(sideGaps([sided([20, 8], [20, 9])], 90, NOW)[0]?.real).toBe(false);
    expect(sideGaps([sided([20, 8], [24, 8])], 90, NOW)[0]?.real).toBe(true);
  });

  it('sin los dos lados apuntados no hay nada que comparar', () => {
    expect(sideGaps([session(NOW - DAY, [lift('press', [set(60, 8)])])], 90, NOW)).toEqual([]);
  });
});

describe('lo que cuesta descansar poco', () => {
  const work = (rest: number, reps: number) => session(NOW - DAY, [lift('press', [set(60, 10), ...times(5, () => set(60, reps, { restSec: rest }))])]);

  it('agrupa por tramos y da la mediana de lo que se conserva', () => {
    const buckets = restBuckets([work(90, 7), work(200, 9)], 30, NOW);
    expect(buckets).toEqual([
      { from: 60, to: 120, kept: 70, sets: 5 },
      { from: 180, to: 240, kept: 90, sets: 5 },
    ]);
  });

  it('se calla los tramos con pocas series y los descansos que puso la regla', () => {
    const few = session(NOW - DAY, [lift('press', [set(60, 10), set(60, 8, { restSec: 130 })])]);
    const auto = session(NOW - DAY, [lift('press', [set(60, 10), ...times(6, () => set(60, 6, { restSec: 180, restFrom: 'auto', restRaw: 9 }))])]);
    expect(restBuckets([few, auto], 30, NOW)).toEqual([]);
  });
});

describe('cuánto se mueve', () => {
  const day = (ago: number, weight = 50) => session(NOW - ago * DAY, [lift('press', [set(weight, 10)])]);

  it('compara con la ventana anterior, igual de larga', () => {
    const { current, before } = windowTotals([day(1), day(3, 60), day(9), day(15)], 7, NOW);
    expect(current).toMatchObject({ sessions: 2, tonnage: 1100, sets: 2 });
    expect(before).toMatchObject({ sessions: 1, tonnage: 500 });
  });

  it('si entonces aún no se apuntaba, no compara', () => {
    expect(windowTotals([day(1), day(9)], 30, NOW).before).toBeNull();
  });

  it('suma por semanas de lunes a domingo, con las semanas vacías a cero', () => {
    /* Hoy es miércoles: hace 2 días fue lunes de esta semana y hace 3, domingo
       de la anterior. */
    const weeks = weeklyTonnage([day(2), day(3, 60), day(20)], 12, NOW);
    expect(weeks.map((w) => w.value)).toEqual([500, 0, 600, 500]);
    expect(new Date(weeks[3]!.at).getDay()).toBe(1);
  });

  it('las series semanales de un músculo cuentan media la de quien ayuda', () => {
    const muscles: LoggedExercise['muscles'] = [{ muscle: 'pecho', share: 0.7 }, { muscle: 'triceps', share: 0.2 }];
    const s = session(NOW - DAY, [lift('press', times(4, () => set(60, 8)), muscles)]);
    expect(weeklySets([s], 'pecho', 8, NOW).at(-1)?.value).toBe(4);
    expect(weeklySets([s], 'triceps', 8, NOW).at(-1)?.value).toBe(2);
  });
});
