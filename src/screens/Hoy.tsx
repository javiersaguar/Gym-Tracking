import { useMemo } from 'react';
import { DayStrip } from '../components/DayStrip';
import { ExerciseThumb } from '../components/ExerciseThumb';
import { RoutineSwitch } from '../components/RoutineSwitch';
import { BarList, ConsistencyGrid } from '../components/charts';
import { Icon } from '../components/icons';
import { Button, PageTitle, SectionTitle, Stat, TextButton } from '../components/ui';
import { cycleState } from '../lib/actions';
import { duration, hhmm, kg, plural, relativeDay, setText, tonnage } from '../lib/format';
import { balance, sessionStats } from '../lib/metrics';
import { referenceFor } from '../lib/reference';
import { MUSCLE_LABEL, type Store } from '../lib/types';

export function Hoy({
  store,
  onStart,
  onResume,
  onNavigate,
}: {
  store: Store;
  onStart: (dayId: string) => void;
  onResume: () => void;
  onNavigate: (to: string) => void;
}) {
  const cycle = useMemo(() => cycleState(store), [store]);
  const { sessions, active } = store;
  const { day, lastSession } = cycle;

  const week = useMemo(() => {
    const from = Date.now() - 7 * 86_400_000;
    const stats = sessions.filter((s) => s.start >= from).map(sessionStats);
    return {
      count: stats.length,
      tonnage: stats.reduce((a, b) => a + b.tonnage, 0),
      time: stats.reduce((a, b) => a + b.durationSec, 0),
      sets: stats.reduce((a, b) => a + b.sets, 0),
    };
  }, [sessions]);

  const focus = useMemo(
    () =>
      balance(sessions, 14)
        .filter((b) => b.sets > 0)
        .sort((a, b) => b.sets - a.sets)
        .slice(0, 4),
    [sessions],
  );

  const byDay = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of sessions) {
      const at = new Date(s.start).setHours(0, 0, 0, 0);
      m.set(at, (m.get(at) ?? 0) + sessionStats(s).tonnage);
    }
    return m;
  }, [sessions]);

  /* Lo que se va a proponer en la primera serie de cada ejercicio. */
  const plan = useMemo(
    () => day.exercises.map((e) => ({ ...e, ref: referenceFor(store, e.id, { dayId: day.id, routineId: cycle.routine.id })?.sets[0] ?? null })),
    [store, day],
  );

  const heading = active
    ? 'Entreno en marcha'
    : cycle.trainedToday
      ? 'Ya has entrenado hoy'
      : day.rest
        ? 'Toca descansar'
        : 'Listo para entrenar';

  /* El ciclo ya ha avanzado al terminar: hay que decir que lo de abajo es lo
     siguiente y no lo de hoy, o el botón engaña. */
  const line = active
    ? `${active.dayName}, empezado a las ${hhmm(active.start)}.`
    : cycle.trainedToday
      ? `Lo siguiente es el día ${day.index}: ${day.name.toLowerCase()}.`
      : day.rest
        ? `Día ${day.index} del ciclo. Si prefieres entrenar, elige otro día aquí abajo.`
        : `Día ${day.index} del ciclo: ${day.name.toLowerCase()}.`;

  return (
    <div className="grid grid-cols-1 gap-10">
      <div>
        <PageTitle hint={line}>{heading}</PageTitle>

        {/* Tras un parón el ciclo sigue donde se dejó. Sin decirlo, ver el mismo
            día de hace dos semanas parece que la app se ha quedado colgada. */}
        {!active && !cycle.trainedToday && (cycle.daysSinceLast ?? 0) >= 3 && (
          <p className="mt-2 text-caption text-ink-muted">
            Llevas {plural(cycle.daysSinceLast as number, 'día')} sin entrenar. El ciclo sigue donde lo dejaste.
          </p>
        )}

        {(active || !day.rest) && (
          <Button
            variant={cycle.trainedToday && !active ? 'outline' : 'primary'}
            size="lg"
            buzz
            className="mt-6"
            onClick={() => (active ? onResume() : onStart(day.id))}
          >
            {active ? 'Seguir con el entreno' : cycle.trainedToday ? `Empezar el día ${day.index}` : 'Empezar entreno'}
            <Icon name="flecha" className="h-4 w-4" />
          </Button>
        )}
      </div>

      <section>
        <SectionTitle action={<RoutineSwitch store={store} onManage={() => onNavigate('/rutina')} />}>El ciclo</SectionTitle>
        <DayStrip
          days={cycle.routine.days}
          selected={day.id}
          onPick={(d) => (active ? onResume() : d.rest ? onNavigate('/rutina') : onStart(d.id))}
        />
        {!active && <p className="mt-3 text-caption text-ink-muted">Toca cualquier otro día para entrenarlo ahora.</p>}
      </section>

      {!active && !day.rest && (
        <section>
          <SectionTitle hint={plan.some((e) => e.ref) ? 'A la derecha, tu primera serie de la vez anterior.' : undefined}>
            {cycle.trainedToday ? 'Lo siguiente' : 'Lo que toca'}
          </SectionTitle>
          <ol className="grid grid-cols-1 gap-1">
            {plan.map((e, i) => (
              <li key={`${e.id}-${i}`} className="flex min-h-[3.25rem] items-center gap-3">
                <ExerciseThumb id={e.id} size="sm" label={e.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium text-ink">{e.name}</span>
                  <span className="tnum block text-caption text-ink-muted">
                    {plural(e.plannedSets, 'serie')} de {e.repRange[0]} a {e.repRange[1]}
                  </span>
                </span>
                {e.ref && <span className="tnum shrink-0 text-body font-semibold text-ink">{setText(e.ref)}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <SectionTitle
          action={
            <TextButton icon="adelante" onClick={() => onNavigate('/progreso')}>
              Ver progreso
            </TextButton>
          }
        >
          Últimos 7 días
        </SectionTitle>
        <div className="card flex justify-between gap-4 p-5">
          <Stat label="Entrenos" value={week.count} hint={week.count ? plural(Math.round(week.sets), 'serie') : 'Ninguno aún'} />
          <Stat label="Tonelaje" value={tonnage(week.tonnage)} />
          <Stat label="Tiempo" value={week.count ? duration(week.time) : '0 min'} />
        </div>
      </section>

      {focus.length > 0 && (
        <section>
          <SectionTitle hint="Series de cada músculo en los últimos 14 días.">Lo más trabajado</SectionTitle>
          <BarList
            data={focus.map((b) => ({ key: b.muscle, label: MUSCLE_LABEL[b.muscle], value: b.sets, display: kg(b.sets) }))}
          />
        </section>
      )}

      {sessions.length > 0 && (
        <section>
          <SectionTitle hint="Las últimas 12 semanas. Cuanto más fuerte el color, más kilos movidos.">Constancia</SectionTitle>
          <ConsistencyGrid days={byDay} weeks={12} format={tonnage} />
        </section>
      )}

      {lastSession && (
        <button
          type="button"
          onClick={() => onNavigate(`/sesion/${lastSession.id}`)}
          className="card pressable flex w-full items-center gap-4 p-5 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-caption text-ink-muted">Último entreno, {relativeDay(lastSession.start).toLowerCase()}</span>
            <span className="mt-1 block truncate text-title font-semibold text-ink">{lastSession.dayName}</span>
            <span className="tnum mt-0.5 block text-caption text-ink-muted">
              {tonnage(sessionStats(lastSession).tonnage)} en {duration(sessionStats(lastSession).durationSec)}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-caption font-semibold text-accent">
            Ver análisis <Icon name="adelante" className="h-3 w-3" />
          </span>
        </button>
      )}
    </div>
  );
}
