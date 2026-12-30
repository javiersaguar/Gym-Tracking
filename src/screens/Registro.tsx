import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Glide } from '../components/Glide';
import { download } from '../components/banners';
import { Icon } from '../components/icons';
import { Button, Empty, PageTitle, ScaleDots, cx } from '../components/ui';
import { toCsv } from '../lib/csv';
import { clock, duration, hhmm, kg, longDate, plural, tonnage } from '../lib/format';
import { haptic } from '../lib/hooks';
import { exerciseStats, isFilled, sessionStats } from '../lib/metrics';
import { limbs } from '../lib/session';
import { markBackedUp } from '../lib/storage';
import { toast } from '../lib/toast';
import type { Session, Store } from '../lib/types';

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Todo lo apuntado, serie a serie y sin resumir. Es el sitio al que se viene a
 * comprobar un dato concreto, así que aquí prima que quepa.
 */
export function Registro({ store, onStart }: { store: Store; onStart: () => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [touched, setTouched] = useState<{ id: string } | null>(null);
  const toggle = useCallback((id: string) => {
    haptic(8);
    setOpen((now) => (now === id ? null : id));
    setTouched({ id });
  }, []);
  const search = useDeferredValue(query);

  const sessions = useMemo(
    () =>
      [...store.sessions]
        .sort((a, b) => b.start - a.start)
        .map((session) => ({
          session,
          text: plain([session.dayName, longDate(session.start), session.note ?? '', ...session.exercises.map((e) => e.name)].join(' ')),
        })),
    [store.sessions],
  );

  const shown = useMemo(() => {
    const words = plain(search).split(/\s+/).filter(Boolean);
    return sessions.filter((s) => words.every((w) => s.text.includes(w)));
  }, [sessions, search]);

  const totals = useMemo(
    () =>
      store.sessions
        .map(sessionStats)
        .reduce((a, b) => ({ sets: a.sets + b.sets, reps: a.reps + b.reps, tons: a.tons + b.tonnage }), { sets: 0, reps: 0, tons: 0 }),
    [store.sessions],
  );

  if (!sessions.length) {
    return (
      <Empty
        title="Todavía no hay nada apuntado"
        body="Cada serie que marques queda aquí con su peso, sus repeticiones, el RIR y el descanso de antes."
        action={
          <Button variant="outline" onClick={onStart}>
            Ver qué toca hoy
          </Button>
        }
      />
    );
  }

  const save = () => {
    /* La marca del principio es lo que hace que Excel abra bien los acentos. */
    download(`\uFEFF${toCsv(store.sessions)}`, `gym-tracking-registro-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
    markBackedUp();
    toast('Registro descargado en CSV');
  };

  return (
    <Glide still={touched} className="grid grid-cols-1 gap-6">
      <div data-glide>
        <PageTitle
          hint={
            <span className="tnum">
              {plural(sessions.length, 'entreno')} con {plural(Math.round(totals.sets), 'serie')} y{' '}
              {plural(totals.reps, 'repetición', 'repeticiones')}. En total, {tonnage(totals.tons)}.
            </span>
          }
        >
          Registro
        </PageTitle>
      </div>

      <div data-glide className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar por ejercicio, día o fecha</span>
          <Icon name="buscar" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ejercicio, día o fecha" className="field pl-10" />
        </label>
        <Button icon="descargar" onClick={save} aria-label="Descargar todo en CSV">
          CSV
        </Button>
      </div>

      <ul className="grid grid-cols-1 gap-2">
        {shown.map(({ session }) => (
          <Entry key={session.id} session={session} open={open === session.id} onToggle={toggle} />
        ))}
      </ul>
      {!shown.length && <p className="py-4 text-body text-ink-muted">Nada coincide con «{search.trim()}».</p>}
    </Glide>
  );
}

const Entry = memo(function Entry({
  session,
  open,
  onToggle,
}: {
  session: Session;
  open: boolean;
  onToggle: (id: string) => void;
}) {
  const stats = useMemo(() => sessionStats(session), [session]);
  return (
    <li data-glide={session.id} className={cx('card overflow-hidden', !open && 'lazy-paint [contain-intrinsic-size:auto_96px]')}>
      <button
        type="button"
        onClick={() => onToggle(session.id)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left active:bg-sunken"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-caption text-ink-muted">
            {longDate(session.start)}, {hhmm(session.start)}
          </span>
          <span className="mt-0.5 block truncate text-title font-semibold text-ink">{session.dayName}</span>
          <span className="tnum mt-0.5 block text-caption text-ink-muted">
            {tonnage(stats.tonnage)}, {plural(Math.round(stats.sets), 'serie')}, {duration(stats.durationSec)}
          </span>
        </span>
        <Icon
          name="abajo"
          className={cx('h-3.5 w-3.5 text-ink-faint transition-transform duration-panel ease-out', open && 'rotate-180')}
        />
      </button>
      {open && <Detail session={session} restAvg={stats.restAvg} />}
    </li>
  );
});

function Detail({ session, restAvg }: { session: Session; restAvg: number | null }) {
  return (
    <div data-leave className="unfold grid grid-cols-1 gap-5 px-4 pb-5 pt-1">
      {session.exercises.map((ex, i) => {
        const done = ex.sets.filter(isFilled);
        if (!done.length) return null;
        const withSides = done.some((s) => s.sideRestSec != null);
        return (
          <div key={`${ex.exerciseId}-${i}`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-line pb-1.5">
              <h3 className="text-body font-semibold">{ex.name}</h3>
              <span className="tnum shrink-0 text-caption text-ink-muted">{tonnage(exerciseStats(ex).tonnage)}</span>
            </div>
            <table className="mt-1 w-full text-caption">
              <thead>
                <tr className="text-left text-micro text-ink-faint">
                  <th scope="col" className="w-9 py-1.5 font-medium">
                    Serie
                  </th>
                  <th scope="col" className="py-1.5 pl-3 font-medium">
                    Kilos
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    Reps
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    RIR
                  </th>
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Descanso
                  </th>
                </tr>
              </thead>
              <tbody className="tnum text-ink">
                {done.map((set, n) => (
                  <tr key={set.id}>
                    <td className="py-1 text-ink-faint">{n + 1}</td>
                    <td className="py-1 pl-3 font-medium">
                      {kg(set.weight)}
                      {set.right && set.right.weight !== set.weight && ` / ${kg(set.right.weight)}`}
                    </td>
                    <td className="py-1 font-medium">
                      {set.reps}
                      {set.right && ` / ${set.right.reps}`}
                      {/* «8 +2» son ocho completas y dos a medias, no diez. */}
                      {(set.partials ?? 0) > 0 && <span className="font-normal text-ink-faint"> +{set.partials}</span>}
                    </td>
                    <td className="py-1 text-ink-muted">{set.rir == null ? '' : set.rir >= 4 ? '4+' : set.rir}</td>
                    <td className="py-1 text-right text-ink-muted">
                      {set.restSec != null && clock(set.restSec)}
                      {set.restFrom === 'auto' && <span className="text-ink-faint">*</span>}
                      {withSides && set.sideRestSec != null && (
                        <span className="block text-micro text-ink-faint">
                          {clock(set.sideRestSec)} entre {limbs(ex)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}

      {(session.note || session.feel != null) && (
        <div className="flex items-start gap-3 rounded-lg bg-sunken p-3.5 text-body text-ink-muted">
          {session.feel != null && <ScaleDots value={session.feel} className="mt-1.5" />}
          <p>{session.note ?? `Sensación ${session.feel} de 5`}</p>
        </div>
      )}
      <p className="tnum text-micro text-ink-faint">
        {restAvg != null && `Descanso medio de ${clock(restAvg)}. `}
        {session.exercises.some((e) => e.sets.some((s) => s.restFrom === 'auto')) &&
          'Con asterisco, los que el reloj marcó en menos de un minuto y se cuentan por defecto.'}
      </p>
    </div>
  );
}
