import { useMemo, useState } from 'react';
import { BarList, Columns, Scatter } from '../../components/charts';
import { Chips, SectionTitle } from '../../components/ui';
import { clock, kg, percent, plural, setText, shortDate } from '../../lib/format';
import { restBuckets, type RestBucket } from '../../lib/insights';
import { recovery, restVsPerformance, sessionStats } from '../../lib/metrics';
import { autoRests } from '../../lib/rest';
import { catalogName } from '../../lib/routine';
import type { RestRule, Session } from '../../lib/types';
import { spanName, Ventana } from './comun';

const DAY = 86_400_000;

function name({ from, to }: RestBucket): string {
  return to == null ? `Más de ${from / 60} min` : `De ${from / 60} a ${to / 60} min`;
}

const kept = (b: RestBucket) => Math.round(b.kept);

/** Lo que dicen tus series, en una frase y sin sacar más de lo que hay. Si los
 *  descansos cortos no salen peor, se dice: también es una respuesta. */
function reading(buckets: RestBucket[]): string {
  const [short, long] = [buckets[0], buckets.at(-1)];
  if (!short || !long || short === long) return 'Necesitas al menos cinco series comparables en cada tramo para ver la diferencia.';
  if (kept(long) === kept(short)) return 'En los tramos más corto y más largo mantuviste el mismo porcentaje de repeticiones.';
  return `${name(long)} de descanso: ${percent(kept(long))} de las repeticiones. ${name(short)}: ${percent(kept(short))}.`;
}

export function Descanso({
  sessions,
  rule,
  days,
  onDays,
}: {
  sessions: Session[];
  rule: RestRule;
  days: number;
  onDays: (d: number) => void;
}) {
  const recent = useMemo(() => sessions.filter((s) => s.start >= Date.now() - days * DAY), [sessions, days]);
  const buckets = useMemo(() => restBuckets(sessions, days), [sessions, days]);
  const auto = useMemo(() => autoRests(recent), [recent]);
  const means = useMemo(
    () =>
      [...recent]
        .sort((a, b) => a.start - b.start)
        .flatMap((s) => {
          const value = sessionStats(s).restAvg;
          return value == null ? [] : [{ key: s.id, value, label: shortDate(s.start) }];
        }),
    [recent],
  );
  const clouds = useMemo(() => {
    const ids = new Set(recent.flatMap((s) => s.exercises.map((e) => e.exerciseId)));
    return [...ids]
      .map((id) => ({ id, label: catalogName(id), points: restVsPerformance(recent, id) }))
      .filter((x) => x.points.length >= 3)
      .sort((a, b) => b.points.length - a.points.length);
  }, [recent]);
  const [picked, setPicked] = useState<string | null>(null);
  const cloud = clouds.find((c) => c.id === picked) ?? clouds[0];

  const dots = useMemo(
    () =>
      (cloud?.points ?? []).map((p) => ({
        x: p.rest,
        y: p.ratio * 100,
        text: `${setText(p)} tras ${clock(p.rest)}`,
      })),
    [cloud],
  );
  const ys = dots.map((d) => d.y);
  const longest = Math.max(300, ...dots.map((d) => d.x));

  return (
    <div className="grid grid-cols-1 gap-10">
      <section>
        <Ventana days={days} onDays={onDays} />
        <div className="mt-6">
          <SectionTitle hint={reading(buckets)}>Repeticiones según el descanso</SectionTitle>
          {buckets.length > 0 && (
            <>
              <BarList
                zeros
                max={Math.max(100, ...buckets.map(kept))}
                data={buckets.map((b) => ({
                  key: String(b.from),
                  label: name(b),
                  value: kept(b),
                  display: percent(kept(b)),
                  note: plural(b.sets, 'serie'),
                }))}
              />
              <p className="mt-4 text-caption text-ink-muted">
                Mediana de las repeticiones respecto a la primera serie con el mismo peso. El 100 % equivale a repetirla.
              </p>
            </>
          )}
        </div>
      </section>

      {cloud && (
        <section>
          <SectionTitle hint="Cada punto es una serie. La línea discontinua muestra la estimación de la app para la segunda serie.">
            Serie a serie
          </SectionTitle>
          <Chips items={clouds} value={cloud.id} onPick={setPicked} label="Qué ejercicio" />
          <div key={cloud.id} className="mt-5">
            <Scatter
              dots={dots}
              curve={(x) => recovery(x) * 100}
              xMax={longest}
              xStep={longest > 420 ? 120 : 60}
              yRange={[Math.min(45, ...ys), Math.max(110, ...ys)]}
              xLabel={(x) => (x ? `${kg(x / 60)} min` : '0')}
              yLabel={(y) => percent(y)}
              height={220}
            />
          </div>
        </section>
      )}

      {means.length > 1 && (
        <section>
          <SectionTitle hint="Incluye los descansos corregidos y los que ha completado la regla automática.">Descanso medio por entreno</SectionTitle>
          <Columns data={means} format={clock} height={150} ends={[means[0]!.label, means.at(-1)!.label]} />
        </section>
      )}

      {!recent.length && <p className="text-body text-ink-muted">No hay entrenos en {spanName(days)}.</p>}
      {auto > 0 && (
        <p className="text-caption text-ink-muted">
          En {plural(auto, 'serie')} el reloj marcó menos de {clock(rule.below)} y se cuenta como {clock(rule.value)}. Se incluyen en la media, pero se excluyen de la comparación de repeticiones.
        </p>
      )}
    </div>
  );
}
