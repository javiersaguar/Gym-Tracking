import { useMemo, useState } from 'react';
import { ChangeList, type ChangeDatum } from '../../components/charts';
import { Card, Chips, Empty, SectionTitle, cx } from '../../components/ui';
import { percent, setText, shortDate, signedPct } from '../../lib/format';
import { cycleReview, RETEST, type LiftReview } from '../../lib/insights';
import { routineOf } from '../../lib/places';
import { activeRoutine } from '../../lib/routine';
import type { Store } from '../../lib/types';
import { useFold } from './comun';

/**
 * Este ciclo frente al anterior: cada día con la vez anterior de ese mismo día,
 * que es también de donde salen los kilos que se proponen al marcar series.
 */
export function Ciclo({
  store,
  onSession,
  onExercise,
}: {
  store: Store;
  onSession: (id: string) => void;
  onExercise: (id: string, routineId: string) => void;
}) {
  const used = useMemo(() => {
    const ids = new Set(store.sessions.map(routineOf));
    return store.routines.filter((r) => ids.has(r.id));
  }, [store.sessions, store.routines]);
  const [picked, setPicked] = useState(store.routineId);
  const routine = used.find((r) => r.id === picked) ?? used[0] ?? activeRoutine(store);
  const review = useMemo(() => cycleReview(store.sessions, routine), [store.sessions, routine]);

  const row = (l: LiftReview): ChangeDatum => ({
    key: l.key,
    label: l.name,
    value: l.pct,
    display: signedPct(l.pct, 1),
    note: `${setText(l.now)}, antes ${setText(l.before)}. Día ${l.day.index}`,
    onClick: () => onExercise(l.exerciseId, routine.id),
  });
  const [ups, moreUps] = useFold(review.lifts.filter((l) => l.pct > 0).map(row), 5);
  const [downs, moreDowns] = useFold(review.lifts.filter((l) => l.pct < 0).reverse().map(row), 5);
  const same = review.lifts.filter((l) => l.pct === 0);
  /* La misma escala arriba y abajo, para que una subida y una bajada del mismo
     tamaño midan lo mismo. */
  const limit = Math.max(RETEST * 2, ...review.lifts.map((l) => Math.abs(l.pct)));

  return (
    <div className="grid grid-cols-1 gap-10">
      {used.length > 1 && (
        <Chips
          items={used.map((r) => ({ id: r.id, label: r.name }))}
          value={routine.id}
          onPick={setPicked}
          label="Qué rutina comparar"
        />
      )}

      {!review.days.length ? (
        <Empty
          title="Falta repetir un día"
          body="Cuando vuelvas a hacer un día del ciclo, aquí verás qué ha cambiado desde la vez anterior."
        />
      ) : (
        <>
          <Card className="p-5">
            {review.pct != null && (
              <p className={cx('tnum text-figure-xl font-semibold', review.pct > 0 ? 'text-accent' : 'text-ink')}>
                {signedPct(review.pct, 1)}
              </p>
            )}
            <p className="mt-2 text-body text-ink-muted">
              De media, entre la última vez que hiciste cada día y la anterior. Cuenta fuerza y volumen, y ya descuenta que
              descansaras más o menos.
            </p>
          </Card>

          <section>
            <SectionTitle hint="Toca un día para ver su análisis.">Día a día</SectionTitle>
            <ChangeList
              limit={Math.max(10, ...review.days.map((d) => Math.abs(d.pct ?? 0)))}
              data={review.days.map((d) => ({
                key: d.day.id,
                label: `${d.day.index}. ${d.day.name}`,
                value: d.pct ?? 0,
                display: d.pct == null ? 'Sin dato' : signedPct(d.pct),
                note: `${shortDate(d.last.start)} frente al ${shortDate(d.prev.start)}`,
                onClick: () => onSession(d.last.id),
              }))}
            />
          </section>

          {ups.length > 0 && (
            <section>
              <SectionTitle hint={NOISE}>Lo que ha subido</SectionTitle>
              <ChangeList data={ups} limit={limit} noise={RETEST} />
              {moreUps}
            </section>
          )}
          {downs.length > 0 && (
            <section>
              <SectionTitle hint={ups.length ? undefined : NOISE}>Lo que ha bajado</SectionTitle>
              <ChangeList data={downs} limit={limit} noise={RETEST} />
              {moreDowns}
            </section>
          )}
          {same.length > 0 && (
            <p className="text-caption text-ink-muted">
              {same.length === 1 ? 'Un ejercicio salió igual' : `Otros ${same.length} ejercicios salieron igual`}, con los mismos kilos y las
              mismas repeticiones en la mejor serie.
            </p>
          )}
        </>
      )}
    </div>
  );
}

const NOISE = `Compara tu mejor serie. La franja azul es lo que varía la fuerza de un día a otro, un ${percent(RETEST, 1)}: lo que no sale de ahí todavía no dice nada.`;
