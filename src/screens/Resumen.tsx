import { useMemo, useState } from 'react';
import { ExerciseThumb } from '../components/ExerciseThumb';
import { Confirm } from '../components/Sheet';
import { ChangeList } from '../components/charts';
import { Icon, type IconName } from '../components/icons';
import { Button, Card, IconButton, PageTitle, Pill, ScaleDots, SectionTitle, Stat, cx } from '../components/ui';
import { addSessions, deleteSession } from '../lib/actions';
import { analyse, indexTone, restStory, VERDICT_COPY, type ExerciseReview, type Note } from '../lib/analysis';
import { clock, duration, hhmm, kg, kilos, longDate, plural, relativeDay, setText, signedPct, tonnage } from '../lib/format';
import type { MuscleProgress } from '../lib/metrics';
import { toast } from '../lib/toast';
import { MUSCLE_LABEL, type Session, type Store } from '../lib/types';

const NOTE_ICON: Record<Note['kind'], { icon: IconName; color: string; label: string }> = {
  good: { icon: 'hecho', color: 'text-good-ink', label: 'A favor' },
  watch: { icon: 'aviso', color: 'text-warn-ink', label: 'Atención' },
  info: { icon: 'info', color: 'text-ink-faint', label: 'Dato' },
};

const order = (i: number) => ({ '--i': i }) as React.CSSProperties;

export function Resumen({
  store,
  session,
  fresh,
  onNavigate,
  onDeleted,
}: {
  store: Store;
  session: Session;
  /** Recién terminada: se cierra volviendo a la portada, no al historial. */
  fresh?: boolean;
  onNavigate: (to: string) => void;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  const analysis = useMemo(() => {
    const history = store.sessions
      .filter((s) => s.id !== session.id && s.start < session.start)
      .sort((a, b) => b.start - a.start);
    return analyse(session, history, store.seedRefs, store.settings.weightStep, store.routines);
  }, [store.sessions, store.seedRefs, store.settings.weightStep, store.routines, session]);

  const { stats, index, verdict, headline, muscles, prs, notes, exercises, attribution: split } = analysis;
  const tone = indexTone(index);
  const story = split && restStory(split);

  return (
    <div className="grid grid-cols-1 gap-10">
      <div className="grid grid-cols-1 gap-6">
        <PageTitle
          hint={
            <>
              {session.dayName}. {longDate(session.start)}, a las {hhmm(session.start)}.
            </>
          }
        >
          {VERDICT_COPY[verdict].title}
        </PageTitle>

        <Card className="p-5">
          {index != null && (
            <>
              <div className="flex items-baseline gap-3">
                <span className={cx('tnum text-figure-xl font-semibold', tone.text)}>{index}</span>
                <span className={cx('text-body font-semibold', tone.text)}>{tone.label}</span>
              </div>
              <IndexMeter value={index} />
            </>
          )}
          <p className={cx('text-body text-ink-muted', index != null && 'mt-4')}>{headline}</p>

          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-line pt-5">
            <Stat label="Duración" value={duration(stats.durationSec)} />
            <Stat label="Tonelaje" value={tonnage(stats.tonnage)} hint={`${Math.round(stats.density)} kg por minuto`} />
            <Stat label="Series" value={kg(stats.sets)} hint={plural(stats.reps, 'repetición', 'repeticiones')} />
            <Stat label="Descanso medio" value={stats.restAvg != null ? clock(stats.restAvg) : 'Sin medir'} />
          </div>
        </Card>
      </div>

      {prs.length > 0 && (
        <section>
          <SectionTitle>{prs.length === 1 ? 'Un récord' : `${prs.length} récords`}</SectionTitle>
          <ul className="stagger grid grid-cols-1 gap-2">
            {prs.map((pr, i) => (
              <li key={pr.exerciseId} style={order(i)} className="flex items-center gap-4 rounded-xl bg-accent-wash p-4">
                <Icon name="trofeo" className="stamp h-7 w-7 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink">{pr.name}</span>
                  <span className="tnum block text-caption text-ink-muted">
                    {setText(pr)}, unos {kilos(pr.e1rm, 0)} a una repetición
                  </span>
                </span>
                <span className="tnum shrink-0 text-body font-semibold text-accent-deep">
                  {signedPct(((pr.e1rm - pr.prev) / pr.prev) * 100, 1)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle hint="Cada uno frente a lo que hiciste este mismo día en el ciclo anterior.">Ejercicio a ejercicio</SectionTitle>
        <ul className="grid grid-cols-1 gap-2">
          {exercises.map((e) => (
            <ExerciseRow key={e.exerciseId} review={e} sessionAt={session.start} />
          ))}
        </ul>
        {!exercises.length && <p className="text-body text-ink-muted">No se marcó ninguna serie.</p>}
      </section>

      {split && story && (
        <section>
          <SectionTitle hint={story.text}>Efecto estimado del descanso</SectionTitle>
          <ChangeList
            data={[
              { key: 'total', label: 'Volumen total', value: split.totalPct, display: signedPct(split.totalPct) },
              { key: 'descanso', label: 'Por el descanso', value: split.restPct, display: signedPct(split.restPct) },
              { key: 'real', label: 'A igual descanso', value: split.realPct, display: signedPct(split.realPct) },
            ]}
          />
        </section>
      )}

      {muscles.length > 0 && (
        <section>
          <SectionTitle hint="El 100 representa tu referencia para ese día. La app ajusta el volumen según los descansos.">
            Por grupo muscular
          </SectionTitle>
          <MuscleTable rows={muscles} />
        </section>
      )}

      {notes.length > 0 && (
        <section>
          <SectionTitle>Lectura del entreno</SectionTitle>
          <ul className="grid grid-cols-1 gap-4">
            {notes.map((n) => {
              const { icon, color, label } = NOTE_ICON[n.kind];
              return (
                <li key={n.text} className="flex gap-3">
                  <span role="img" aria-label={label} className={cx('mt-1', color)}>
                    <Icon name={icon} className="h-[18px] w-[18px]" />
                  </span>
                  <p className="text-body text-ink-muted">{n.text}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(session.note || session.feel != null) && (
        <section>
          <SectionTitle action={session.feel != null && <ScaleDots value={session.feel} className="origin-right scale-150" />}>
            Cómo te sentiste
          </SectionTitle>
          <p className="text-body text-ink-muted">{session.note ?? `${session.feel} de 5, sin nota.`}</p>
        </section>
      )}

      <div className="flex gap-2">
        <Button
          variant={fresh ? 'primary' : 'outline'}
          size="lg"
          block
          onClick={() => onNavigate(fresh ? '/' : '/historial')}
        >
          {fresh ? 'Volver a la portada' : 'Ver todos los entrenos'}
        </Button>
        <IconButton icon="borrar" label="Borrar este entreno" className="h-[3.25rem] w-[3.25rem]" onClick={() => setConfirming(true)} />
      </div>

      <Confirm
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Borrar este entreno"
        body="Sale del histórico y deja de contar en tu progreso y en lo que se propone al marcar series."
        yes="Borrar"
        onYes={() => {
          const gone = deleteSession(session.id);
          setConfirming(false);
          onDeleted();
          if (gone) toast('Entreno borrado', { label: 'Deshacer', run: () => addSessions([gone]) });
        }}
      />
    </div>
  );
}

/** Dónde cae el índice respecto a tu media, que es el 100 y va en el centro. */
function IndexMeter({ value }: { value: number }) {
  const at = ((Math.max(80, Math.min(120, value)) - 80) / 40) * 100;
  return (
    <div className="relative mx-1.5 mt-3 h-8" aria-hidden>
      <span className="absolute inset-x-0 top-[5px] h-0.5 rounded-full bg-line" />
      <span className="absolute left-1/2 top-[-3px] h-[18px] w-0.5 -translate-x-1/2 rounded-full bg-line-strong" />
      <span className="absolute left-1/2 top-5 -translate-x-1/2 text-micro text-ink-faint">Tu media</span>
      <span
        className="stamp absolute top-0 -ml-1.5 h-3 w-3 rounded-full bg-accent ring-[3px] ring-paper"
        style={{ left: `${at}%` }}
      />
    </div>
  );
}

const MOVE = {
  sube: { icon: 'sube', color: 'text-good-ink' },
  baja: { icon: 'baja', color: 'text-warn-ink' },
  mantiene: { icon: 'igual', color: 'text-ink-faint' },
  nuevo: { icon: 'info', color: 'text-ink-faint' },
} as const satisfies Record<ExerciseReview['advice']['move'], { icon: IconName; color: string }>;

function ExerciseRow({ review: e, sessionAt }: { review: ExerciseReview; sessionAt: number }) {
  const extras = [
    e.restAvg != null && `descanso de ${clock(e.restAvg)}`,
    e.rirAvg != null && `RIR ${kg(e.rirAvg)}`,
  ].filter(Boolean);
  const move = MOVE[e.advice.move];
  return (
    <Card as="li" className="p-4">
      <div className="flex gap-3">
        <ExerciseThumb id={e.exerciseId} size="sm" label={e.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-body font-semibold leading-snug text-ink">{e.name}</p>
            {e.deltaPct != null && (
              <Pill tone={e.deltaPct > 1 ? 'good' : e.deltaPct < -1 ? 'warn' : 'neutral'}>{signedPct(e.deltaPct, 1)}</Pill>
            )}
          </div>
          <p className="tnum mt-1 text-caption text-ink">
            {plural(e.sets, 'serie')}, la mejor {e.best}
          </p>
          {e.against && (
            <p className="tnum text-caption text-ink-muted">
              {e.against.sameDay ? 'Ciclo anterior' : `Otro día, ${relativeDay(e.against.at, sessionAt).toLowerCase()}`}: {e.against.best}
            </p>
          )}
          <p className="tnum text-caption text-ink-faint">{[tonnage(e.tonnage), ...extras].join(', ')}</p>
        </div>
      </div>
      <p className="mt-3 flex gap-2.5 rounded-lg bg-sunken p-3 text-caption text-ink-muted">
        <Icon name={move.icon} className={cx('mt-0.5', move.color)} />
        <span>
          <span className="font-semibold text-ink">La próxima vez. </span>
          {e.advice.text}
        </span>
      </p>
    </Card>
  );
}

/** Fuerza y volumen son las dos piezas del índice; el descanso va al lado y en
 *  gris porque explica, pero no puntúa. */
function MuscleTable({ rows }: { rows: MuscleProgress[] }) {
  const cell = (r: number | null, plain?: boolean) => {
    if (r == null) return <span className="text-ink-faint">sin dato</span>;
    const color = plain ? 'text-ink-faint' : r > 1.02 ? 'text-good-ink' : r < 0.98 ? 'text-warn-ink' : 'text-ink';
    return <span className={color}>{signedPct((r - 1) * 100)}</span>;
  };
  return (
    <table className="w-full text-caption">
      <thead>
        <tr className="text-right text-micro text-ink-faint">
          <th scope="col" className="pb-1 text-left font-medium">
            Músculo
          </th>
          <th scope="col" className="pb-1 font-medium">
            Fuerza
          </th>
          <th scope="col" className="pb-1 font-medium">
            Volumen
          </th>
          <th scope="col" className="pb-1 font-medium">
            Descanso
          </th>
          <th scope="col" className="pb-1 font-medium">
            Índice
          </th>
        </tr>
      </thead>
      <tbody className="tnum">
        {rows.map((m) => {
          const tone = indexTone(m.index);
          return (
            <tr key={m.muscle} className="text-right align-top">
              <th scope="row" className="py-2 text-left font-normal">
                <span className="block text-body font-medium text-ink">{MUSCLE_LABEL[m.muscle]}</span>
                <span className="block text-micro text-ink-faint">
                  {plural(m.current.sets, 'serie')}, {tonnage(m.current.tonnage)}
                </span>
              </th>
              {m.baseline ? (
                <>
                  <td className="py-2.5 font-medium">{cell(m.parts.capacity)}</td>
                  <td className="py-2.5 font-medium">{cell(m.parts.volumeAdjusted)}</td>
                  <td className="py-2.5">{cell(m.parts.restEffect, true)}</td>
                </>
              ) : (
                <td colSpan={3} className="py-2.5 pl-3 text-micro text-ink-faint">
                  Primera vez, será la referencia
                </td>
              )}
              <td className={cx('py-2 pl-2', tone.text)}>
                <span className="block text-body font-semibold">{m.index ?? ''}</span>
                <span className="block text-micro font-medium">{tone.label}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
