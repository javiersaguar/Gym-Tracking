import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Clock } from '../components/Clock';
import { ExerciseCard } from '../components/ExerciseCard';
import { ExercisePicker } from '../components/ExercisePicker';
import { ExerciseSheet } from '../components/ExerciseSheet';
import { Glide } from '../components/Glide';
import { NightRest, RestDock, type NextUp } from '../components/RestDock';
import { Sheet } from '../components/Sheet';
import { Button, IconButton, Scale, Stat } from '../components/ui';
import {
  addExerciseToSession,
  canMark,
  discardSession,
  finishSession,
  markRemaining,
  markSet,
  markSide,
  restoreExercise,
  resumeSession,
} from '../lib/actions';
import { clock, duration, plural, setText } from '../lib/format';
import { haptic, useKeepAwake, useTimer } from '../lib/hooks';
import { personalBests, setE1RM, setReps } from '../lib/metrics';
import { prefersReduced } from '../lib/motion';
import { placeOf, samePlace, seedsAt } from '../lib/places';
import { fillFrom, referenceFor, sourceLabel, suggestionFor } from '../lib/reference';
import {
  averageRest,
  bySides,
  currentSet,
  lastDone,
  limbs,
  nextSet,
  pendingSide,
  progressOf,
  setAt,
  sideName,
  type Side,
} from '../lib/session';
import { getStore } from '../lib/storage';
import { clearTimer, startRest, stopRest, takeRest, type Slot } from '../lib/timer';
import { toast } from '../lib/toast';
import type { Session, Store } from '../lib/types';

/* Escala ordinal, sin caritas: en una interfaz de datos los emojis leen como
   decoración y el orden se entiende mejor si lo dibuja el propio control. */
const FEELINGS = [
  { value: 1, label: 'Fatal' },
  { value: 2, label: 'Flojo' },
  { value: 3, label: 'Normal' },
  { value: 4, label: 'Bien' },
  { value: 5, label: 'Brutal' },
];

const keyOf = (exIdx: number, setIdx: number) => `${exIdx}:${setIdx}`;

export function Entreno({
  store,
  active,
  onFinished,
  onExit,
}: {
  store: Store;
  active: Session;
  onFinished: (sessionId: string) => void;
  onExit: () => void;
}) {
  const timer = useTimer();
  /* La serie que se ha tocado para corregirla o para hacerla fuera de orden.
     Sin tocar ninguna, manda la que toca. */
  const [picked, setPicked] = useState<Slot | null>(null);
  const [menu, setMenu] = useState(0);
  const [sheet, setSheet] = useState<'ejercicio' | 'anadir' | 'cerrar' | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  useKeepAwake(store.settings.keepAwake);

  const { seedRefs, settings, routines } = store;
  /* Las marcas de aquí son solo las de este gimnasio. */
  const { routineId } = active;
  const place = placeOf({ routineId }, routines);
  const sessions = useMemo(() => samePlace(store.sessions, { routineId }, routines), [store.sessions, routineId, routines]);
  const bests = useMemo(() => personalBests(sessions, seedsAt({ seedRefs, routines }, place)), [sessions, seedRefs, routines, place]);
  const bestsRef = useRef(bests);
  bestsRef.current = bests;

  const ids = active.exercises.map((e) => e.exerciseId).join('|');
  const references = useMemo(
    () => new Map(ids.split('|').map((id) => [id, referenceFor({ sessions, seedRefs, routines }, id, { dayId: active.dayId, routineId }, active.id)])),
    [ids, sessions, seedRefs, routines, active.dayId, routineId, active.id],
  );

  const progress = progressOf(active);
  const pickedSet = picked && setAt(active, picked);
  /* La que se apunta con «Hecha»: la elegida si está por hacer, y si no la que
     va detrás de la última marcada. */
  const target = picked && pickedSet && !pickedSet.done ? picked : currentSet(active);
  const open = pickedSet ? picked : target;
  const last = lastDone(active);
  // Al cambiar de modo o deshacer una serie, el reloj entre lados
  // solo tiene sentido mientras quede un lado pendiente.
  useEffect(() => {
    if (timer.kind === 'brazos' && !active.exercises.some((ex) => ex.sets.some((set) => set.sideDone))) {
      clearTimer();
    }
  }, [active, timer.kind]);
  const waiting = timer.pending?.kind === 'series' ? timer.pending.sec : null;

  const rows = useRef(new Map<string, HTMLElement>());
  const register = useCallback((exIdx: number, setIdx: number, el: HTMLElement | null) => {
    if (el) rows.current.set(keyOf(exIdx, setIdx), el);
    else rows.current.delete(keyOf(exIdx, setIdx));
  }, []);

  /* Solo se mueve si la serie no se ve entera: lo justo, y nada más. Cuenta el
     sitio en el que va a quedar y no en el que se la ve, que puede estar
     llegando todavía; por eso no vale `scrollIntoView`. */
  const bring = useCallback((slot: Slot) => {
    requestAnimationFrame(() => {
      const el = rows.current.get(keyOf(slot.exIdx, slot.setIdx));
      if (!el) return;
      let top = 0;
      for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
      const margin = getComputedStyle(el);
      const highest = top - parseFloat(margin.scrollMarginTop);
      const lowest = top + el.offsetHeight + parseFloat(margin.scrollMarginBottom) - window.innerHeight;
      const to = window.scrollY > highest ? highest : window.scrollY < lowest ? lowest : null;
      if (to != null) window.scrollTo({ top: to, behavior: prefersReduced() ? 'auto' : 'smooth' });
    });
  }, []);

  const openSet = useCallback((exIdx: number, setIdx: number | null) => {
    haptic(6);
    setPicked(setIdx == null ? null : { exIdx, setIdx });
  }, []);

  const goOn = useCallback(
    (from: Slot) => {
      const now = getStore().active;
      const next = now && nextSet(now, from);
      setPicked(null);
      if (next) {
        startRest(next, 'series');
        bring(next);
      } else clearTimer();
    },
    [bring],
  );

  const mark = useCallback(
    (exIdx: number, setIdx: number, side?: Side) => {
      const slot = { exIdx, setIdx };
      const ex = getStore().active?.exercises[exIdx];
      const set = ex?.sets[setIdx];
      if (!ex || !set) return;

      const oneByOne = bySides(ex) && !!ex.sideRest;
      const chosen = side ?? pendingSide(set);
      const preview = fillFrom(set, suggestionFor(ex, setIdx, references.get(ex.exerciseId) ?? null), bySides(ex));
      const reps = chosen === 'izq' ? preview.reps : preview.right?.reps;
      if (!canMark(exIdx, setIdx) || (oneByOne && !reps)) {
        /* Ni la has escrito ni hay de dónde copiarla. Se abre y se deja el
           cursor en las repeticiones, que es lo que falta. */
        haptic([14, 60, 14]);
        flushSync(() => setPicked(slot));
        const fields = rows.current.get(keyOf(exIdx, setIdx))?.querySelectorAll<HTMLInputElement>('input[aria-label^="Repeticiones"]');
        fields?.[oneByOne && chosen === 'der' ? 1 : 0]?.focus();
        return;
      }

      if (oneByOne && !set.sideDone) {
        markSide(exIdx, setIdx, chosen, takeRest('series'));
        haptic(14);
        startRest(slot, 'brazos');
        setPicked(slot);
        bring(slot);
        return;
      }

      const before = Math.max(0, ...ex.sets.filter((s) => s.done).map(setE1RM), bestsRef.current.get(ex.exerciseId)?.e1rm ?? 0);
      markSet(exIdx, setIdx, oneByOne ? null : takeRest('series'), oneByOne ? takeRest('brazos') : null);
      const now = getStore().active;
      const saved = now && setAt(now, slot);
      if (saved && bestsRef.current.has(ex.exerciseId) && setE1RM(saved) > before * 1.005) {
        setFlash(saved.id);
        haptic([16, 50, 16, 50, 24]);
      } else haptic(14);
      goOn(slot);
    },
    [bring, goOn, references],
  );

  const markAll = useCallback(
    (exIdx: number) => {
      const before = getStore().active?.exercises[exIdx];
      if (!before) return;
      const canFill = before.sets.some((set, i) => !set.done && canMark(exIdx, i));
      const n = canFill ? markRemaining(exIdx, takeRest('series')) : 0;
      if (!n) {
        haptic([14, 60, 14]);
        toast('No hay marcas de otras veces con las que rellenarlas');
        return;
      }
      haptic(14);
      goOn({ exIdx, setIdx: before.sets.length - 1 });
      toast(n === 1 ? 'Serie marcada' : `${n} series marcadas`, {
        label: 'Deshacer',
        run: () => restoreExercise(exIdx, before),
      });
    },
    [goOn],
  );

  /* «Listo»: el tiempo se queda esperando a que marques la serie, y se ve en
     su sitio mientras tanto. */
  const endRest = useCallback(() => void stopRest(), []);

  const showMenu = useCallback((exIdx: number) => {
    haptic(6);
    setMenu(exIdx);
    setSheet('ejercicio');
  }, []);

  const next = useMemo((): NextUp | null => {
    if (!target) return null;
    const ex = active.exercises[target.exIdx];
    const set = ex?.sets[target.setIdx];
    if (!ex || !set) return null;
    const reference = references.get(ex.exerciseId) ?? null;
    const hint = suggestionFor(ex, target.setIdx, reference);
    const sides = bySides(ex);
    const filled = fillFrom(set, hint, sides);
    const side = sides && ex.sideRest ? pendingSide(set) : null;
    const shown = side === 'der' ? (filled.right ?? filled) : filled;
    const entry = { weight: shown.weight, reps: shown.reps, right: side || !sides ? null : filled.right };
    const typed = set.reps > 0 && set.weight > 0;
    return {
      key: `${ex.exerciseId}-${target.exIdx}-${target.setIdx}-${side ?? ''}`,
      exercise: ex.name,
      which: side ? `Serie ${target.setIdx + 1}, ${sideName(ex, side)}` : `Serie ${target.setIdx + 1}`,
      values: setReps(filled) > 0 ? setText(entry) : null,
      origin: !hint || typed ? null : hint.from === 'serie' ? 'Como la serie anterior' : reference && sourceLabel(reference),
      limbs: limbs(ex),
    };
  }, [active, references, target]);

  const close = () => setSheet(null);
  const markNext = () => target && mark(target.exIdx, target.setIdx, pendingSideOf(active, target));
  const finish = () => {
    haptic(8);
    setSheet('cerrar');
  };

  const discard = () => {
    clearTimer();
    const gone = discardSession();
    onExit();
    if (gone) {
      toast('Entreno descartado', {
        label: 'Deshacer',
        run: () => {
          resumeSession(gone);
          window.location.hash = '/entreno';
        },
      });
    }
  };

  return (
    <div className="pb-72">
      <header className="bar safe-top sticky top-0 z-bar -mx-5 mb-4 px-5 pb-2">
        <div className="flex items-center gap-2">
          <IconButton icon="atras" label="Volver a la portada" onClick={onExit} className="-ml-3" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-title font-semibold leading-tight">{active.dayName}</h1>
            <p className="tnum text-caption text-ink-muted">
              <Clock from={active.start} className="font-medium text-accent" />
              <span className="ml-2.5">
                {progress.done} de {plural(progress.total, 'serie')}
              </span>
            </p>
          </div>
          <Button size="sm" onClick={finish}>
            Terminar
          </Button>
        </div>
        <div
          role="progressbar"
          aria-label="Series hechas"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          className="mt-2 h-[3px] overflow-hidden rounded-full bg-line-soft"
        >
          <span
            className="block h-full origin-left rounded-full bg-accent transition-transform duration-panel ease-out"
            style={{ transform: `scaleX(${progress.pct / 100})` }}
          />
        </div>
      </header>

      <Glide className="grid grid-cols-1 gap-3">
        {active.exercises.map((ex, i) => (
          <ExerciseCard
            key={`${ex.exerciseId}-${ex.sets[0]?.id ?? i}`}
            ex={ex}
            exIdx={i}
            reference={references.get(ex.exerciseId) ?? null}
            record={bests.get(ex.exerciseId)?.e1rm ?? null}
            open={open?.exIdx === i ? open.setIdx : null}
            next={target?.exIdx === i ? target.setIdx : null}
            justDone={last?.exIdx === i ? last.setIdx : null}
            waiting={target?.exIdx === i ? waiting : null}
            flash={flash}
            firstSet={i === 0}
            rule={settings.restRule}
            step={settings.weightStep}
            place={place}
            onOpen={openSet}
            onMark={mark}
            onMenu={showMenu}
            register={register}
          />
        ))}
        <div data-glide className="grid justify-items-center gap-1">
          <Button variant="quiet" icon="mas" block onClick={() => setSheet('anadir')} className="h-14 border border-dashed border-line-strong">
            Añadir un ejercicio
          </Button>
          <Button variant="quiet" size="sm" onClick={discard} className="mt-2 text-ink-faint">
            Descartar este entreno
          </Button>
        </div>
      </Glide>

      <RestDock next={next} onMark={markNext} onStop={endRest} onFinish={finish} />
      <NightRest enabled={settings.dimOnRest} next={next} />

      <ExerciseSheet
        open={sheet === 'ejercicio'}
        onClose={close}
        ex={active.exercises[menu] ?? null}
        exIdx={menu}
        count={active.exercises.length}
        sessions={sessions}
        best={bests.get(active.exercises[menu]?.exerciseId ?? '') ?? null}
        onMarkAll={markAll}
      />

      <Sheet open={sheet === 'anadir'} onClose={close} title="Añadir un ejercicio">
        <p className="mb-3 text-caption text-ink-muted">Solo para el entreno de hoy. La rutina no se toca.</p>
        <ExercisePicker
          taken={new Set(active.exercises.map((e) => e.exerciseId))}
          onPick={(id) => {
            addExerciseToSession(id, 2);
            close();
            bring({ exIdx: active.exercises.length, setIdx: 0 });
          }}
        />
      </Sheet>

      <FinishSheet
        open={sheet === 'cerrar'}
        onClose={close}
        session={active}
        onDiscard={discard}
        onFinish={(feel, note) => {
          clearTimer();
          const id = finishSession(feel, note);
          if (id) onFinished(id);
        }}
      />
    </div>
  );
}

function pendingSideOf(session: Session, slot: Slot): Side | undefined {
  const set = setAt(session, slot);
  return set?.sideDone ? pendingSide(set) : undefined;
}

function FinishSheet({
  open,
  onClose,
  session,
  onFinish,
  onDiscard,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  onFinish: (feel: number | null, note?: string) => void;
  onDiscard: () => void;
}) {
  const [feel, setFeel] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const { done, total } = progressOf(session);
  const rest = averageRest(session);
  const partial = session.exercises.flatMap((ex) => ex.sets).filter((set) => set.sideDone).length;
  const left = total - done - partial;

  if (done === 0 && !partial) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title="No hay ninguna serie hecha"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" onClick={onDiscard}>
              Descartar
            </Button>
            <Button size="lg" variant="primary" onClick={onClose}>
              Seguir
            </Button>
          </div>
        }
      >
        <p className="text-body text-ink-muted">Sin series no hay nada que guardar. Marca alguna o descarta el entreno.</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Terminar el entreno"
      footer={
        <Button size="lg" variant="primary" block buzz onClick={() => onFinish(feel, note.trim() || undefined)}>
          Guardar y ver el análisis
        </Button>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Duración" value={duration(((session.end ?? Date.now()) - session.start) / 1000)} />
        <Stat label="Series" value={done + partial} unit={`de ${total}`} />
        <Stat label="Descanso" value={rest == null ? 'Sin medir' : clock(rest)} />
      </div>

      {partial > 0 && (
        <p className="mt-4 text-caption text-ink-muted">
          {partial === 1 ? 'En una serie solo has marcado un lado.' : `En ${partial} series solo has marcado un lado.`} Se guardará solo lo que has hecho.
        </p>
      )}
      {left > 0 && (
        <p className="mt-4 text-caption text-ink-muted">
          {left === 1 ? 'Queda una serie sin marcar y no se guarda.' : `Quedan ${left} series sin marcar y no se guardan.`} El
          análisis solo cuenta lo hecho.
        </p>
      )}

      <p className="mb-2.5 mt-6 text-body font-semibold text-ink">¿Cómo ha ido?</p>
      <Scale options={FEELINGS} value={feel} onChange={setFeel} />

      <label htmlFor="nota" className="mb-2 mt-6 block text-body font-semibold text-ink">
        Nota <span className="font-normal text-ink-faint">(opcional)</span>
      </label>
      <textarea
        id="nota"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Molestia en el hombro, mucha cola en la prensa…"
        className="field resize-none"
      />
    </Sheet>
  );
}
