import { useMemo } from 'react';
import { RoutineSwitch } from '../components/RoutineSwitch';
import { Wordmark } from '../components/Wordmark';
import { Icon, type IconName } from '../components/icons';
import { Button, cx } from '../components/ui';
import { cycleState } from '../lib/actions';
import { startDemo, stopDemo } from '../lib/demo';
import { duration, hhmm, longDate, plural, relativeDay, tonnage } from '../lib/format';
import { haptic } from '../lib/hooks';
import { sessionStats } from '../lib/metrics';
import { progressOf } from '../lib/session';
import { isDemo, sessionsSinceBackup } from '../lib/storage';
import type { Store } from '../lib/types';

const order = (i: number) => ({ '--i': i }) as React.CSSProperties;

/**
 * Lo primero que se ve al abrir la app.
 *
 * No es un panel de control, es un vestíbulo: qué día toca, un botón y a dónde
 * se puede ir. Las cifras van al final a propósito.
 */
export function Portada({
  store,
  onStart,
  onNavigate,
}: {
  store: Store;
  onStart: (dayId: string) => void;
  onNavigate: (to: string) => void;
}) {
  const cycle = useMemo(() => cycleState(store), [store]);
  const { active, sessions } = store;
  const { day, lastSession } = cycle;

  const { week, total } = useMemo(() => {
    const from = Date.now() - 7 * 86_400_000;
    const sum = (list: typeof sessions) =>
      list.map(sessionStats).reduce((a, b) => ({ tonnage: a.tonnage + b.tonnage, time: a.time + b.durationSec }), {
        tonnage: 0,
        time: 0,
      });
    const recent = sessions.filter((s) => s.start >= from);
    return { week: { count: recent.length, ...sum(recent) }, total: { count: sessions.length, ...sum(sessions) } };
  }, [sessions]);

  const pending = sessionsSinceBackup(store);
  const backupDue = pending >= store.settings.backupEvery;

  const [firstLine, secondLine] = splitHeading(active ? active.dayName : day.name);
  const sets = day.exercises.reduce((a, e) => a + e.plannedSets, 0);

  /* El titular grande es el día siguiente, no el de hoy: sin decirlo, un
     «Descanso» enorme justo después de entrenar se lee como si tocara hoy. */
  const line = active
    ? `Empezado a las ${hhmm(active.start)}. Te quedan ${plural(progressOf(active).total - progressOf(active).done, 'serie')}.`
    : cycle.trainedToday
      ? `Ya has entrenado hoy. Lo siguiente es el día ${day.index}.`
      : day.rest
        ? `Es el día ${day.index} del ciclo. Si prefieres entrenar, puedes elegir otro.`
        : `Día ${day.index} del ciclo, con ${plural(day.exercises.length, 'ejercicio')} y ${plural(sets, 'serie')}.`;

  const places: { to: string; icon: IconName; title: string; body: string; warn?: boolean }[] = [
    { to: '/hoy', icon: 'hoy', title: 'Hoy', body: 'El ciclo, la semana y tu constancia' },
    { to: '/progreso', icon: 'progreso', title: 'Progreso', body: 'Tus músculos en 3D, fuerza y kilos' },
    { to: '/registro', icon: 'registro', title: 'Registro', body: 'Todas las series, una a una' },
    {
      to: '/historial',
      icon: 'analisis',
      title: 'Análisis',
      body: total.count ? `${plural(total.count, 'entreno')}, ${tonnage(total.tonnage)} movidas`.replace('kg movidas', 'kg movidos') : 'Aún sin entrenos guardados',
    },
    { to: '/rutina', icon: 'rutina', title: 'Rutina', body: 'Días, ejercicios y series de cada rutina' },
    {
      to: '/ajustes',
      icon: 'ajustes',
      title: 'Ajustes',
      body: backupDue ? `Toca hacer copia, van ${plural(pending, 'entreno')}` : 'Descansos, aspecto y copia de tus datos',
      warn: backupDue,
    },
  ];

  return (
    <div className="flex min-h-[100dvh] flex-col safe-bottom">
      <header className="safe-top flex items-center justify-between gap-2 pt-3">
        <Wordmark />
        <RoutineSwitch store={store} onManage={() => onNavigate('/rutina')} className="min-w-0" />
      </header>

      <div className="stagger flex-1 pt-10">
        <p className="text-caption text-ink-muted" style={order(0)}>
          {longDate(Date.now())}
        </p>

        <h1 className="mt-3 font-display text-display-xl" style={order(1)}>
          {firstLine}
          {secondLine && <span className="block text-ink-muted">{secondLine}</span>}
        </h1>

        <p className="mt-4 max-w-sm text-body text-ink-muted" style={order(2)}>
          {line}
        </p>

        <div className="mt-7 flex flex-col items-start gap-1.5" style={order(3)}>
          <Button
            variant="primary"
            size="lg"
            buzz
            onClick={() => (active ? onNavigate('/entreno') : day.rest ? onNavigate('/rutina') : onStart(day.id))}
          >
            {active ? 'Seguir con el entreno' : day.rest ? 'Elegir un día' : 'Empezar entreno'}
            <Icon name="flecha" className="h-4 w-4" />
          </Button>
          {lastSession && !active && (
            <Button variant="quiet" className="-ml-4" onClick={() => onNavigate(`/sesion/${lastSession.id}`)}>
              Análisis de {relativeDay(lastSession.start).toLowerCase()}
            </Button>
          )}
        </div>

        <nav className="mt-12 grid grid-cols-1 gap-0.5" aria-label="Secciones" style={order(4)}>
          {places.map((d) => (
            <button
              key={d.to}
              type="button"
              onClick={() => {
                haptic(8);
                onNavigate(d.to);
              }}
              className="pressable group -mx-2 flex items-center gap-4 rounded-lg px-2 py-2.5 text-left hover:bg-sunken active:bg-sunken"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-sunken text-ink-muted transition-colors duration-pop group-hover:bg-paper group-hover:text-accent">
                <Icon name={d.icon} className="h-[22px] w-[22px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-title font-semibold text-ink">{d.title}</span>
                <span className={cx('block text-caption', d.warn ? 'text-warn-ink' : 'text-ink-muted')}>{d.body}</span>
              </span>
              <Icon name="adelante" className="h-3.5 w-3.5 text-ink-faint" />
            </button>
          ))}
        </nav>

        {/* Una app de seguimiento vacía no se puede juzgar: esto la enseña llena
            sin tocar lo de verdad, que el ejemplo vive solo en memoria. */}
        <section className="mt-12 rounded-xl bg-sunken p-5" style={order(5)}>
          <p className="text-caption text-ink-muted">
            {isDemo()
              ? 'Estás viendo catorce semanas de ejemplo. Tus datos siguen guardados y sin tocar.'
              : 'Puedes ver la app llena con un histórico de ejemplo. No se guarda nada y tus datos no se tocan.'}
          </p>
          <Button
            className="mt-3"
            size="sm"
            onClick={() => {
              haptic();
              if (isDemo()) stopDemo();
              else {
                startDemo();
                onNavigate('/progreso');
              }
            }}
          >
            {isDemo() ? 'Salir del ejemplo' : 'Ver el ejemplo'}
          </Button>
        </section>
      </div>

      <footer className="flex items-baseline justify-between gap-4 pb-5 pt-10 text-caption">
        <span className="text-ink-muted">Últimos 7 días</span>
        <span className={cx('tnum text-right', week.count ? 'text-ink' : 'text-ink-muted')}>
          {week.count ? `${plural(week.count, 'entreno')}, ${tonnage(week.tonnage)}, ${duration(week.time)}` : 'Sin entrenos'}
        </span>
      </footer>
    </div>
  );
}

/* Palabras con las que un renglón no puede terminar. */
const CONNECTORS = new Set(['y', 'e', 'de', 'del', 'la', 'el', 'en', 'con']);

/** Parte el nombre del día en dos renglones equilibrados. */
function splitHeading(text: string): [string, string] {
  const words = text.split(' ');
  if (words.length < 2) return [text, ''];
  let cut = Math.ceil(words.length / 2);
  while (cut > 1 && CONNECTORS.has((words[cut - 1] as string).toLowerCase())) cut -= 1;
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}
