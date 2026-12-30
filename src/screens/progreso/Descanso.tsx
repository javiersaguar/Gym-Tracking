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

const lost = (b: RestBucket) => Math.round(Math.max(0, 100 - b.kept));

/** Lo que dicen tus series, en una frase y sin sacar más de lo que hay. Si los
 *  descansos cortos no salen peor, se dice: también es una respuesta. */
function reading(buckets: RestBucket[]): string {
  const [short, long] = [buckets[0], buckets.at(-1)];
  if (!short || !long || short === long) return 'Cuando tengas series con descansos distintos, verás cuánto te cuesta acortarlos.';
  const [a, b] = [name(short).toLowerCase(), name(long).toLowerCase()];
  return lost(short) > lost(long)
    ? `Descansando ${a} pierdes un ${percent(lost(short))} de las repeticiones. Descansando ${b}, un ${percent(lost(long))}.`
    : `En tus series no se nota: descansando ${b} no te salen más repeticiones que descansando ${a}.`;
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
          <SectionTitle hint={reading(buckets)}>Cuánto te cuesta descansar poco</SectionTitle>
          {buckets.length > 0 && (
            <>
              <BarList
                zeros
                data={buckets.map((b) => ({
                  key: String(b.from),
                  label: name(b),
                  value: lost(b),
                  display: lost(b) ? `−${percent(lost(b))}` : 'Nada',
                  note: plural(b.sets, 'serie'),
                }))}
              />
              <p className="mt-4 text-caption text-ink-muted">
                Repeticiones que pierdes respecto a la primera serie del ejercicio, con el mismo peso.
              </p>
            </>
          )}
        </div>
      </section>

      {cloud && (
        <section>
          <SectionTitle hint="Cada punto es una serie tuya. La línea es lo que espera la app para descontar el descanso: si tus puntos caen siempre a un lado, no te describe bien.">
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
          <SectionTitle hint="Cuánto varía de un entreno a otro. El análisis ya descuenta estas diferencias.">Descanso medio por entreno</SectionTitle>
          <Columns data={means} format={clock} height={150} ends={[means[0]!.label, means.at(-1)!.label]} />
        </section>
      )}

      {!recent.length && <p className="text-body text-ink-muted">No hay entrenos en {spanName(days)}.</p>}
      {auto > 0 && (
        <p className="text-caption text-ink-muted">
          En {plural(auto, 'serie')} el reloj marcó menos de {clock(rule.below)} y se cuenta como {clock(rule.value)}. No entran en las
          comparaciones de arriba, porque nadie las midió.
        </p>
      )}
    </div>
  );
}
