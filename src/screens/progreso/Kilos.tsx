import { useMemo } from 'react';
import { BarList, Columns } from '../../components/charts';
import { SectionTitle, Stat } from '../../components/ui';
import { duration, kg, percent, plural, shortDate, signedPct, tonnage } from '../../lib/format';
import { weeklyTonnage, windowTotals } from '../../lib/insights';
import { balance, exerciseVolumes } from '../../lib/metrics';
import { MUSCLE_LABEL, type Muscle, type Session } from '../../lib/types';
import { spanName, useFold, Ventana } from './comun';

/** Cuánto se ha movido, cuándo y con qué. */
export function Kilos({
  sessions,
  days,
  onDays,
  onMuscle,
  onExercise,
}: {
  sessions: Session[];
  days: number;
  onDays: (d: number) => void;
  onMuscle: (m: Muscle) => void;
  onExercise: (id: string) => void;
}) {
  const { current, before } = useMemo(() => windowTotals(sessions, days), [sessions, days]);
  const weeks = useMemo(() => weeklyTonnage(sessions, 12), [sessions]);
  const muscles = useMemo(() => balance(sessions, days), [sessions, days]);
  const volumes = useMemo(() => exerciseVolumes(sessions, days), [sessions, days]);
  const [exercises, more] = useFold(volumes, 8);

  /* La semana en curso no entra en la media: aún no ha terminado. */
  const full = weeks.slice(0, -1);
  const mean = full.length ? full.reduce((a, w) => a + w.value, 0) / full.length : 0;
  const change = (now: number, then?: number) => (then ? signedPct((now / then - 1) * 100) : undefined);

  return (
    <div className="grid grid-cols-1 gap-10">
      <section>
        <Ventana days={days} onDays={onDays} />
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6">
          <Stat label="Entrenos" value={current.sessions} hint={before ? `Antes, ${before.sessions}` : undefined} />
          <Stat label="Tonelaje" value={tonnage(current.tonnage)} hint={change(current.tonnage, before?.tonnage)} />
          <Stat label="Series" value={kg(current.sets, 0)} hint={change(current.sets, before?.sets)} />
          <Stat label="Tiempo" value={duration(current.time)} hint={change(current.time, before?.time)} />
        </div>
        <p className="mt-4 text-caption text-ink-muted">
          {before
            ? `Los cambios son respecto a los ${days} días anteriores.`
            : `Cuando lleves más tiempo apuntando, verás el cambio respecto a ${days === 365 ? 'el año anterior' : `los ${days} días anteriores`}.`}
        </p>
      </section>

      {weeks.length > 1 && (
        <section>
          <SectionTitle hint="De lunes a domingo. Pasa el dedo para leer cada una.">Kilos cada semana</SectionTitle>
          <Columns
            height={168}
            data={weeks.map((w, i) => ({
              key: w.at,
              value: w.value,
              label: i === weeks.length - 1 ? 'esta semana, sin acabar' : `semana del ${shortDate(w.at)}`,
            }))}
            format={tonnage}
            reference={mean > 0 ? { value: mean, label: `Media, ${tonnage(mean)}` } : undefined}
            ends={[shortDate(weeks[0]!.at), 'Ahora']}
          />
        </section>
      )}

      <section>
        <SectionTitle hint="Cada ejercicio reparte sus kilos entre los músculos que trabaja. Toca uno para ver cómo ha ido cambiando.">
          Por músculo
        </SectionTitle>
        <BarList
          empty={`No hay entrenos en ${spanName(days)}.`}
          data={muscles.map((m) => ({
            key: m.muscle,
            label: MUSCLE_LABEL[m.muscle],
            value: m.tonnage,
            display: tonnage(m.tonnage),
            note: `${plural(m.sets, 'serie')}, el ${percent(m.sharePct)} de los kilos`,
            onClick: () => onMuscle(m.muscle),
          }))}
        />
      </section>

      <section>
        <SectionTitle>Por ejercicio</SectionTitle>
        <BarList
          empty={`No hay entrenos en ${spanName(days)}.`}
          max={volumes[0]?.tonnage}
          data={exercises.map((e) => ({
            key: e.exerciseId,
            label: e.name,
            value: e.tonnage,
            display: tonnage(e.tonnage),
            note: `${plural(e.sets, 'serie')} y ${plural(e.reps, 'repetición', 'repeticiones')} en ${plural(e.sessions, 'entreno')}`,
            onClick: () => onExercise(e.exerciseId),
          }))}
        />
        {more}
      </section>
    </div>
  );
}
