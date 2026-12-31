import { useMemo, useState } from 'react';
import { ExerciseThumb } from '../../components/ExerciseThumb';
import { Sheet } from '../../components/Sheet';
import { Columns, TrendLine } from '../../components/charts';
import { Pill, Segmented } from '../../components/ui';
import { kg, kilos, percent, setText, shortDate, signedPct, tonnage } from '../../lib/format';
import { liftTrends, RETEST, sideGaps, weeklySets } from '../../lib/insights';
import { isFilled, muscleSeries, repMaxTable, WEEKLY_SETS } from '../../lib/metrics';
import { placeOf, placesOf, seedsAt } from '../../lib/places';
import { catalogName } from '../../lib/routine';
import { MUSCLE_LABEL, type Muscle, type Session, type Store } from '../../lib/types';
import { Part, spanName, Ventana } from './comun';
import { SideGaps } from './Fuerza';

type Window = { days: number; onDays: (d: number) => void };

/** Todo lo de un ejercicio a lo largo del tiempo. Se abre desde cualquier lista
 *  en la que salga. */
export function ExerciseHistory({
  target,
  store,
  onClose,
  ...window
}: Window & { target: { id: string; place?: string } | null; store: Store; onClose: () => void }) {
  return (
    <Sheet open={!!target} onClose={onClose} title={target && catalogName(target.id)}>
      {target && <Lift key={target.id} id={target.id} from={target.place} store={store} {...window} />}
    </Sheet>
  );
}

function Lift({ id, from, store, days, onDays }: Window & { id: string; from?: string; store: Store }) {
  const done = useMemo(
    () => store.sessions.filter((s) => s.exercises.some((e) => e.exerciseId === id && e.sets.some(isFilled))),
    [store.sessions, id],
  );
  const places = useMemo(() => placesOf(done, store.routines), [done, store.routines]);
  const [picked, setPicked] = useState(from);
  const place = picked && places.includes(picked) ? picked : (places[0] ?? '');
  const sessions = useMemo(() => done.filter((s) => placeOf(s, store.routines) === place), [done, store.routines, place]);
  const lift = useMemo(
    () => liftTrends(sessions, days, seedsAt(store, place)).find((l) => l.exerciseId === id),
    [sessions, days, store, place, id],
  );
  const always = useMemo(
    () => liftTrends(sessions, 36_500, seedsAt(store, place)).find((l) => l.exerciseId === id),
    [sessions, store, place, id],
  );
  const records = useMemo(() => repMaxTable(sessions, id), [sessions, id]);
  const gap = useMemo(() => sideGaps(sessions, days).filter((g) => g.exerciseId === id), [sessions, days, id]);
  const best = always?.best;

  return (
    <div className="pb-2">
      <div className="flex items-center gap-4">
        <ExerciseThumb id={id} size="md" play={id} />
        {best && (
          <div className="min-w-0">
            <p className="text-caption text-ink-muted">Tu mejor serie{best.at ? `, el ${shortDate(best.at)}` : ''}</p>
            <p className="tnum mt-1 text-figure font-semibold text-ink">{setText(best)}</p>
            <p className="tnum mt-1 text-caption text-ink-muted">Unos {kilos(best.e1rm, 0)} a una repetición</p>
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3">
        {places.length > 1 && (
          <Segmented options={places.map((p) => ({ value: p, label: p }))} value={place} onChange={setPicked} label="En qué gimnasio" />
        )}
        <Ventana days={days} onDays={onDays} />
      </div>

      <Part
        title={
          <span className="flex items-center justify-between gap-3">
            Fuerza
            {lift?.pct != null && (
              <Pill tone={lift.trend === 'sube' ? 'good' : lift.trend === 'baja' ? 'warn' : 'neutral'}>{signedPct(lift.pct, 1)}</Pill>
            )}
          </span>
        }
        hint={
          lift?.trend === 'igual'
            ? `Se mantiene: por debajo del ${percent(RETEST, 1)} puede ser solo el día.`
            : 'Lo que podrías levantar una vez, calculado con tu mejor serie de cada entreno.'
        }
      >
        <TrendLine
          points={lift?.points ?? []}
          format={(v) => kilos(v, 0)}
          empty={`Hacen falta dos entrenos en ${spanName(days)} para dibujar la línea.`}
        />
      </Part>

      {lift && lift.tonnage.length > 1 && (
        <Part title="Kilos por entreno">
          <Columns
            data={lift.tonnage.map((p) => ({ key: p.at, value: p.value, label: shortDate(p.at) }))}
            format={tonnage}
            height={132}
            ends={[shortDate(lift.tonnage[0]!.at), shortDate(lift.tonnage.at(-1)!.at)]}
          />
        </Part>
      )}

      {gap.length > 0 && (
        <Part title="Un lado frente al otro" hint="La barra va hacia el lado que hace más.">
          <SideGaps gaps={gap} />
        </Part>
      )}

      {records.length > 0 && (
        <Part title="Récords por repeticiones" hint="El mayor peso que has movido a cada número de repeticiones.">
          <table className="tnum w-full text-caption">
            <thead>
              <tr className="text-left text-micro text-ink-faint">
                <th scope="col" className="pb-1.5 font-medium">
                  Repeticiones
                </th>
                <th scope="col" className="pb-1.5 font-medium">
                  Peso
                </th>
                <th scope="col" className="pb-1.5 font-medium">
                  RIR
                </th>
                <th scope="col" className="pb-1.5 text-right font-medium">
                  Cuándo
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.reps}>
                  <th scope="row" className="py-1.5 text-left text-body font-semibold text-ink">
                    {r.reps}
                  </th>
                  <td className="py-1.5 text-body text-ink">{kilos(r.weight)}</td>
                  <td className="py-1.5 text-ink-muted">{r.rir ?? 'Sin apuntar'}</td>
                  <td className="py-1.5 text-right text-ink-muted">{shortDate(r.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Part>
      )}
    </div>
  );
}

/** Lo mismo para un músculo: kilos por entreno y series por semana. */
export function MuscleHistory({
  muscle,
  sessions,
  days,
  onDays,
  onClose,
}: Window & { muscle: Muscle | null; sessions: Session[]; onClose: () => void }) {
  const points = useMemo(() => {
    const from = Date.now() - days * 86_400_000;
    return muscle ? muscleSeries(sessions, muscle).filter((p) => p.at >= from) : [];
  }, [muscle, sessions, days]);
  const weeks = useMemo(() => (muscle ? weeklySets(sessions, muscle, 12) : []), [muscle, sessions]);

  return (
    <Sheet open={!!muscle} onClose={onClose} title={muscle && MUSCLE_LABEL[muscle]}>
      <div className="pb-2">
        <Ventana days={days} onDays={onDays} />
        <Part title="Kilos por entreno" hint="Solo los días en que lo trabajaste.">
          <TrendLine points={points} format={tonnage} empty={`Hacen falta dos entrenos en ${spanName(days)} para dibujar la línea.`} />
        </Part>
        {weeks.length > 1 && (
          <Part title="Series cada semana">
            <Columns
              data={weeks.map((w, i) => ({
                key: w.at,
                value: w.value,
                label: i === weeks.length - 1 ? 'esta semana, sin acabar' : `semana del ${shortDate(w.at)}`,
              }))}
              format={(v) => kg(v)}
              reference={{ value: WEEKLY_SETS[0], label: `${WEEKLY_SETS[0]}, el mínimo recomendado` }}
              height={150}
              ends={[shortDate(weeks[0]!.at), 'Ahora']}
            />
          </Part>
        )}
      </div>
    </Sheet>
  );
}
