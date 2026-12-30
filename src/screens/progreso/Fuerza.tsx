import { useMemo, useState } from 'react';
import { ExerciseThumb } from '../../components/ExerciseThumb';
import { ChangeList, Spark } from '../../components/charts';
import { SectionTitle, Segmented, cx } from '../../components/ui';
import { kilos, percent, plural, setText, signedPct } from '../../lib/format';
import { liftTrends, placeOf, placesOf, RETEST, sideGaps, type LiftTrend, type SideGap, type Trend } from '../../lib/insights';
import { activeRoutine, MAIN_ROUTINE } from '../../lib/routine';
import type { Store } from '../../lib/types';
import { spanName, useFold, Ventana } from './comun';

const margin = percent(RETEST, 1);

/** Marcas de antes de tener la app: son del gimnasio de siempre. */
export function seedsAt(store: Store, place: string): Store['seedRefs'] {
  const main = store.routines.find((r) => r.id === MAIN_ROUTINE);
  return !main || (main.place ?? main.name) === place ? store.seedRefs : {};
}

export function Fuerza({
  store,
  days,
  onDays,
  onExercise,
}: {
  store: Store;
  days: number;
  onDays: (d: number) => void;
  onExercise: (id: string, place: string) => void;
}) {
  const places = useMemo(() => placesOf(store.sessions, store.routines), [store.sessions, store.routines]);
  const [picked, setPicked] = useState(() => {
    const now = activeRoutine(store);
    return now.place ?? now.name;
  });
  const place = places.includes(picked) ? picked : (places[0] ?? picked);
  const sessions = useMemo(
    () => store.sessions.filter((s) => placeOf(s, store.routines) === place),
    [store.sessions, store.routines, place],
  );
  const lifts = useMemo(() => liftTrends(sessions, days, seedsAt(store, place)), [sessions, days, store, place]);
  const gaps = useMemo(() => sideGaps(sessions, days), [sessions, days]);
  const of = (t: Trend) => lifts.filter((l) => l.trend === t).sort((a, b) => Math.abs(b.pct ?? 0) - Math.abs(a.pct ?? 0));
  const open = (id: string) => onExercise(id, place);

  return (
    <div className="grid grid-cols-1 gap-10">
      <section>
        {places.length > 1 && (
          <Segmented
            className="mb-4"
            options={places.map((p) => ({ value: p, label: p }))}
            value={place}
            onChange={setPicked}
            label="En qué gimnasio"
          />
        )}
        <Ventana days={days} onDays={onDays} />
        <p className="mt-6 text-title font-semibold text-ink">{verdict(lifts, days)}</p>
        <p className="mt-1.5 text-caption text-ink-muted">
          Solo cuenta como cambio lo que pasa del {margin}. Es lo que varía tu fuerza de un día a otro sin que hayas mejorado ni
          empeorado.
        </p>
      </section>

      <Group title="Suben" lifts={of('sube')} onOpen={open} />
      <Group title="Bajan" lifts={of('baja')} onOpen={open} />
      <Group title="Se mantienen" lifts={of('igual')} onOpen={open} />
      <Group title="Con pocos entrenos" hint="Hacen falta tres para saber hacia dónde van." lifts={of('corto')} onOpen={open} />

      {gaps.length > 0 && (
        <section>
          <SectionTitle hint="A la derecha, lo que hace de más el lado derecho. A la izquierda, el izquierdo.">
            Un lado frente al otro
          </SectionTitle>
          <SideGaps gaps={gaps} />
        </section>
      )}
    </div>
  );
}

function verdict(lifts: LiftTrend[], days: number): string {
  if (!lifts.length) return `No hay entrenos en ${spanName(days)}.`;
  const n = (t: Trend) => lifts.filter((l) => l.trend === t).length;
  const [up, down, same] = [n('sube'), n('baja'), n('igual')];
  if (up + down + same === 0) return 'Todavía no hay entrenos bastantes para ver una tendencia.';
  const parts = [
    up && `${up} ${up === 1 ? 'sube' : 'suben'}`,
    down && `${down} ${down === 1 ? 'baja' : 'bajan'}`,
    same && `${same} se ${same === 1 ? 'mantiene' : 'mantienen'}`,
  ].filter((p): p is string => !!p);
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
  return `En ${spanName(days)}, ${said}.`;
}

/** Diferencia entre los dos lados, en los ejercicios apuntados por separado. */
export function SideGaps({ gaps }: { gaps: SideGap[] }) {
  return (
    <ChangeList
      even
      noise={RETEST}
      limit={Math.max(RETEST * 2, ...gaps.map((g) => Math.abs(g.pct)))}
      data={gaps.map((g) => ({
        key: g.exerciseId,
        label: g.name,
        value: g.pct,
        display: g.real ? `${g.pct > 0 ? 'Derecho' : 'Izquierdo'}, ${percent(Math.abs(g.pct))} más` : 'Iguales',
        note: `Izquierdo, ${kilos(g.left, 0)} a una repetición. Derecho, ${kilos(g.right, 0)}`,
      }))}
    />
  );
}

function Group({ title, hint, lifts, onOpen }: { title: string; hint?: string; lifts: LiftTrend[]; onOpen: (id: string) => void }) {
  const [shown, more] = useFold(lifts, 6);
  if (!lifts.length) return null;
  return (
    <section>
      <SectionTitle hint={hint}>{title}</SectionTitle>
      <ul className="grid grid-cols-1 gap-1">
        {shown.map((l) => (
          <li key={l.exerciseId}>
            <LiftRow lift={l} onOpen={() => onOpen(l.exerciseId)} />
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}

function LiftRow({ lift, onOpen }: { lift: LiftTrend; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-sunken active:bg-sunken"
    >
      <ExerciseThumb id={lift.exerciseId} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium leading-snug text-ink">{lift.name}</span>
        {lift.best && (
          <span className="tnum mt-0.5 block text-caption text-ink-muted">
            {setText(lift.best)}, {kilos(lift.best.e1rm, 0)} a una
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={cx(
            'tnum text-caption font-semibold',
            lift.trend === 'sube' ? 'text-good-ink' : lift.trend === 'baja' ? 'text-warn-ink' : 'text-ink-muted',
          )}
        >
          {lift.pct == null ? plural(lift.points.length, 'entreno') : signedPct(lift.pct, 1)}
        </span>
        <Spark points={lift.points.map((p) => p.value)} />
      </span>
    </button>
  );
}
