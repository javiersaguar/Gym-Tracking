import { useMemo, type ReactNode } from 'react';
import { addSet, moveExerciseInSession, removeSet, setPerSide, setSideRest, toggleSkip } from '../lib/actions';
import { kilos, listed, relativeDay, setText } from '../lib/format';
import { haptic } from '../lib/hooks';
import { isFilled, type PersonalBest } from '../lib/metrics';
import { bySides, limbs } from '../lib/session';
import { MUSCLE_LABEL, type LoggedExercise, type Session } from '../lib/types';
import { ExerciseDemo } from './ExerciseThumb';
import { Sheet } from './Sheet';
import { ActionRow, SwitchRow } from './ui';

const LAST = 5;

/** Todo lo de un ejercicio que no hace falta tener a la vista entre serie y
 *  serie: cómo se hace, qué se hizo otras veces y qué se puede cambiar hoy. */
export function ExerciseSheet({
  open,
  onClose,
  ex,
  exIdx,
  count,
  sessions,
  best,
  onMarkAll,
}: {
  open: boolean;
  onClose: () => void;
  ex: LoggedExercise | null;
  exIdx: number;
  /** Cuántos ejercicios hay hoy, para saber si se puede mover. */
  count: number;
  sessions: Session[];
  best: PersonalBest | null;
  onMarkAll: (exIdx: number) => void;
}) {
  const past = useMemo(() => {
    if (!ex || !open) return [];
    return sessions
      .map((s) => ({
        id: s.id,
        at: s.start,
        day: s.dayName,
        sets: s.exercises.filter((e) => e.exerciseId === ex.exerciseId).flatMap((e) => e.sets.filter(isFilled)),
      }))
      .filter((s) => s.sets.length)
      .sort((a, b) => b.at - a.at)
      .slice(0, LAST);
  }, [ex, open, sessions]);

  if (!ex) return null;
  const left = ex.sets.filter((s) => !s.done).length;
  const sides = bySides(ex);
  const act = (fn: () => void) => () => {
    haptic(8);
    fn();
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={ex.name}>
      <ExerciseDemo id={ex.exerciseId} name={ex.name} className="mb-4" />
      <p className="text-body text-ink">
        Trabaja {listed(ex.muscles.map((m) => MUSCLE_LABEL[m.muscle].toLowerCase()))}, de {ex.repRange[0]} a {ex.repRange[1]} repeticiones.
      </p>

      <Block title="Las últimas veces">
        {past.length ? (
          <ul className="grid grid-cols-1 gap-3">
            {past.map((s) => (
              <li key={s.id}>
                <p className="tnum text-body text-ink">{s.sets.map((x) => setText(x)).join(', ')}</p>
                <p className="mt-0.5 text-micro text-ink-faint">
                  {relativeDay(s.at)}, {s.day}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">Todavía no lo has hecho ninguna vez.</p>
        )}
        {best && (
          <p className="tnum mt-3 text-caption text-ink-muted">
            Tu mejor serie: {setText(best)}. Equivale a un máximo de {kilos(best.e1rm, 0)} a una repetición.
          </p>
        )}
      </Block>

      <Block title="Cómo lo apuntas">
        <SwitchRow
          title="Por lados"
          hint="Cada lado con sus kilos y sus repeticiones."
          on={sides}
          onChange={(v) => setPerSide(exIdx, v)}
        />
        {sides && (
          <SwitchRow
            title={`Descanso entre ${limbs(ex)}`}
            hint="Marcas un lado, descansas y marcas el otro."
            on={!!ex.sideRest}
            onChange={(v) => setSideRest(exIdx, v)}
          />
        )}
      </Block>

      <Block title="Solo por hoy">
        {left > 0 && (
          <ActionRow
            icon="hecho"
            title={left === 1 ? 'Marcar la serie que queda' : `Marcar las ${left} series que quedan`}
            hint="Con los kilos y las repeticiones del ciclo anterior."
            onClick={() => {
              onClose();
              onMarkAll(exIdx);
            }}
          />
        )}
        <ActionRow icon="mas" title="Añadir una serie" onClick={act(() => addSet(exIdx))} />
        {ex.sets.length > 1 && (
          <ActionRow icon="menos" title="Quitar la última serie" onClick={act(() => removeSet(exIdx, ex.sets.length - 1))} />
        )}
        {exIdx > 0 && (
          <ActionRow icon="subir" title="Hacerlo antes" onClick={act(() => moveExerciseInSession(exIdx, exIdx - 1))} />
        )}
        {exIdx < count - 1 && (
          <ActionRow icon="bajar" title="Dejarlo para después" onClick={act(() => moveExerciseInSession(exIdx, exIdx + 1))} />
        )}
        <ActionRow
          icon="saltar"
          title={ex.skipped ? 'Recuperarlo' : 'Saltarlo'}
          hint={ex.skipped ? undefined : 'La rutina no cambia.'}
          onClick={act(() => toggleSkip(exIdx))}
        />
      </Block>
    </Sheet>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-body font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}
