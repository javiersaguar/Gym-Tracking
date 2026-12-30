import { memo, useState } from 'react';
import {
  addSet,
  patchSet,
  removeSet,
  setPartials,
  setPerSide,
  setRest,
  setRir,
  setSideRest,
  toggleSkip,
  uncompleteSet,
} from '../lib/actions';
import { clock, setText, signed } from '../lib/format';
import { haptic } from '../lib/hooks';
import { e1RM, setE1RM, setReps } from '../lib/metrics';
import { fillFrom, refSet, sourceLabel, suggestionFor, type Reference, type RefSet, type Suggestion } from '../lib/reference';
import { fromClock } from '../lib/rest';
import { bySides, limbs, sideName, type Side } from '../lib/session';
import { MUSCLE_LABEL, type LoggedExercise, type LoggedSet, type RestRule, type SideEntry } from '../lib/types';
import { MAX_WEIGHT, nextWeight } from '../lib/weights';
import { ExerciseThumb } from './ExerciseThumb';
import { useGlide } from './Glide';
import { NumberField } from './NumberField';
import { Icon } from './icons';
import { Button, IconButton, TextButton, ToggleChip, cx } from './ui';

/* ── Casilla ─────────────────────────────────────────────────────────────── */

/**
 * La casilla de la serie. Es el botón más pulsado de la app: 48 px de zona
 * táctil, siempre en el mismo sitio de la fila, esté abierta o cerrada.
 */
function Tick({
  state,
  strong,
  label,
  onClick,
}: {
  state: 'no' | Side | 'si';
  /** La que toca ahora. */
  strong?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={state === 'si'}
      className="pressable grid h-12 w-12 shrink-0 place-items-center"
    >
      <span
        className={cx(
          'relative grid h-9 w-9 place-items-center rounded-lg border-2',
          strong ? 'border-accent bg-accent-wash text-accent' : 'border-line-strong text-ink-faint',
        )}
      >
        {/* Solo invita la que toca: un ✓ en todas las pendientes las hace parecer hechas. */}
        {strong && <Icon name="hecho" className="h-4 w-4" />}
        <span
          aria-hidden
          data-on={state}
          className="tick absolute -inset-0.5 grid place-items-center rounded-lg bg-accent text-paper"
        >
          <Icon name="hecho" className="h-4 w-4" />
        </span>
      </span>
    </button>
  );
}

/* ── Descanso ────────────────────────────────────────────────────────────── */

/**
 * El descanso, escrito donde ocurrió y editable.
 *
 * Un descanso mal apuntado no deja un hueco inocente: el análisis lo usa para
 * separar la mejora real del efecto de haber descansado más. Antes de la
 * primera serie de un ejercicio incluye esperar a que se libere la máquina,
 * que es el que más varía, y por eso lleva su nombre.
 */
function RestLine({
  set,
  between,
  onChange,
}: {
  set: Pick<LoggedSet, 'restSec' | 'restFrom' | 'restRaw'>;
  between: string;
  onChange: (sec: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const glide = useGlide();
  const edit = (on: boolean) => {
    setEditing(on);
    glide();
  };
  const sec = set.restSec;
  const auto = set.restFrom === 'auto';

  if (editing) {
    const mins = Math.floor((sec ?? 0) / 60);
    const secs = (sec ?? 0) % 60;
    return (
      <div className="unfold my-1 rounded-lg border border-line p-3">
        <p className="mb-2.5 text-caption font-medium text-ink">Descanso {between}</p>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Minutos"
            noun="minutos de descanso"
            context={between}
            value={mins}
            onChange={(v) => onChange(v * 60 + secs)}
            max={60}
            decimals={0}
          />
          <NumberField
            label="Segundos"
            noun="segundos de descanso"
            context={between}
            value={secs}
            onChange={(v) => onChange(mins * 60 + Math.min(59, v))}
            step={5}
            max={59}
            decimals={0}
          />
        </div>
        {auto && set.restRaw != null && (
          <p className="mt-2.5 text-caption text-ink-muted">
            El reloj marcó {clock(set.restRaw)}. Es tan poco que se cuenta como {clock(sec ?? 0)}.
          </p>
        )}
        <div className="mt-2.5 flex items-center gap-2">
          <Button size="sm" variant="primary" onClick={() => edit(false)}>
            Listo
          </Button>
          {auto && set.restRaw != null && (
            <Button size="sm" variant="quiet" onClick={() => onChange(set.restRaw as number)}>
              Dejar {clock(set.restRaw)}
            </Button>
          )}
          {sec != null && !auto && (
            <Button size="sm" variant="quiet" onClick={() => onChange(null)}>
              Quitar
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        haptic(8);
        edit(true);
      }}
      aria-label={sec == null ? `Apuntar el descanso ${between}` : `Corregir el descanso ${between}, ${clock(sec)}`}
      className={cx(
        'pressable unfold flex h-9 w-full items-center gap-3 rounded-lg pl-2 text-left text-caption',
        sec != null && sec >= 300 ? 'text-warn-ink' : 'text-ink-muted',
      )}
    >
      <span className="grid w-6 shrink-0 place-items-center">
        <Icon name="reloj" className="h-3.5 w-3.5" />
      </span>
      {sec == null ? (
        <span className="text-ink-faint">Apuntar descanso</span>
      ) : (
        <span className="tnum">
          {clock(sec)}
          {auto && ' por defecto'}
          {between !== 'entre series' && ` ${between}`}
        </span>
      )}
    </button>
  );
}

/* ── Cómo acabó la serie ─────────────────────────────────────────────────── */

const RIR = [0, 1, 2, 3, 4] as const;
const PARTIALS = [0, 1, 2, 3, 4, 5] as const;

function Picks({
  options,
  value,
  onPick,
  label,
  text,
}: {
  options: readonly number[];
  value: number | null;
  onPick: (n: number) => void;
  label: string;
  text: (n: number) => string;
}) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1.5">
      {options.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => {
            haptic(8);
            onPick(n);
          }}
          className={cx(
            'pressable tnum h-10 rounded-lg text-body font-semibold',
            value === n ? 'bg-accent text-paper' : 'bg-sunken text-ink-muted hover:text-ink',
          )}
        >
          {text(n)}
        </button>
      ))}
    </div>
  );
}

/**
 * Repeticiones en la recámara, y las parciales si las hubo. Salen al marcar la
 * serie, que es cuando se sabe, y se quedan a la vista durante el descanso.
 */
function Effort({ set, exIdx, i }: { set: LoggedSet; exIdx: number; i: number }) {
  const [more, setMore] = useState((set.partials ?? 0) > 0);
  const glide = useGlide();
  return (
    <div className="unfold pb-2 pl-2 pr-1 pt-0.5">
      <div className="mb-1.5 flex min-h-[1.75rem] items-center justify-between gap-2">
        <p className="text-caption text-ink-muted">¿Cuántas te quedaban?</p>
        {!more && (
          <TextButton
            onClick={() => {
              setMore(true);
              glide();
            }}
            icon="mas"
            className="min-h-0 py-1"
          >
            Parciales
          </TextButton>
        )}
      </div>
      <Picks
        options={RIR}
        value={set.rir}
        onPick={(n) => setRir(exIdx, i, set.rir === n ? null : n)}
        label={`Repeticiones en recámara de la serie ${i + 1}`}
        text={(n) => (n === 4 ? '4+' : String(n))}
      />
      {more && (
        <div className="unfold mt-3">
          <p className="mb-1.5 text-caption text-ink-muted">Repeticiones parciales al final</p>
          <Picks
            options={PARTIALS}
            value={set.partials ?? 0}
            onPick={(n) => setPartials(exIdx, i, n)}
            label={`Repeticiones parciales de la serie ${i + 1}`}
            text={String}
          />
        </div>
      )}
    </div>
  );
}

/* ── Serie ───────────────────────────────────────────────────────────────── */

const best = (r: RefSet) => Math.max(e1RM(r.weight, r.reps), r.right ? e1RM(r.right.weight, r.right.reps) : 0);

/** Cómo ha quedado la serie frente a la misma del ciclo anterior. */
function versus(set: LoggedSet, ref: RefSet | null): { text: string; better: boolean } | null {
  if (!ref) return null;
  const kilos = set.weight - ref.weight;
  /* Si aquella vez solo se apuntó un lado, vale por los dos. */
  const reps = set.reps - ref.reps + (set.right ? set.right.reps - (ref.right ?? ref).reps : 0);
  if (!kilos && !reps) return { text: 'igual', better: false };
  const parts: string[] = [];
  if (kilos) parts.push(`${signed(kilos)} kg`);
  if (reps) parts.push(`${signed(reps, 0)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`);
  return { text: parts.join(', '), better: setE1RM(set) > best(ref) };
}

function SetRow({
  ex,
  exIdx,
  set,
  i,
  sides,
  reference,
  suggestion,
  open,
  next,
  justDone,
  flash,
  record,
  step,
  routineId,
  onOpen,
  onMark,
  register,
}: {
  ex: LoggedExercise;
  exIdx: number;
  set: LoggedSet;
  i: number;
  sides: boolean;
  reference: Reference | null;
  suggestion: Suggestion | null;
  open: boolean;
  next: boolean;
  justDone: boolean;
  flash: boolean;
  record: boolean;
  step: number;
  routineId?: string;
  onOpen: (exIdx: number, setIdx: number | null) => void;
  onMark: (exIdx: number, setIdx: number, side?: Side) => void;
  register: (exIdx: number, setIdx: number, el: HTMLElement | null) => void;
}) {
  const { done } = set;
  const oneByOne = sides && !!ex.sideRest;
  /* Lo que quedaría escrito al marcarla tal cual está. */
  const preview = done ? set : fillFrom(set, suggestion, sides);
  const typed = !done && (setReps(set) > 0 || set.weight > 0 || (set.right?.weight ?? 0) > 0);
  const known = setReps(preview) > 0;
  const vs = done ? versus(set, reference?.source === 'hoja' ? null : refSet(reference, i)) : null;
  const n = i + 1;

  const origin =
    suggestion == null
      ? 'Sin marca anterior'
      : suggestion.from === 'serie'
        ? 'Como la serie anterior'
        : reference
          ? sourceLabel(reference)
          : '';

  const write = (side: Side, patch: Partial<SideEntry>) => {
    if (side === 'izq') patchSet(exIdx, i, patch);
    else patchSet(exIdx, i, { right: { weight: set.right?.weight ?? 0, reps: set.right?.reps ?? 0, ...patch } });
  };

  const fields = (side: Side, prefix: string, context: string) => {
    const now = side === 'izq' ? set : set.right;
    const hint = side === 'izq' ? preview : preview.right;
    return (
      <>
        <NumberField
          label={prefix ? `${prefix}, kg` : 'Kilos'}
          noun="peso"
          context={context}
          value={now?.weight ?? 0}
          ghost={hint?.weight}
          onChange={(v) => write(side, { weight: v })}
          adjust={(current, direction) => nextWeight(ex.exerciseId, current, direction, step, routineId)}
          max={MAX_WEIGHT}
          tight={oneByOne}
        />
        <NumberField
          label={prefix ? `${prefix}, reps` : 'Repeticiones'}
          noun="repeticiones"
          context={context}
          value={now?.reps ?? 0}
          ghost={hint?.reps}
          onChange={(v) => write(side, { reps: v })}
          max={100}
          decimals={0}
          tight={oneByOne}
        />
      </>
    );
  };

  return (
    <div
      data-glide
      ref={(el) => {
        register(exIdx, i, el);
        return () => register(exIdx, i, null);
      }}
      className={cx('relative scroll-mb-60 scroll-mt-28 rounded-lg', flash && 'wash')}
    >
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Serie ${n}, ${known ? setText(preview) : 'sin rellenar'}`}
          onClick={() => onOpen(exIdx, open ? null : i)}
          className="flex min-h-[3rem] min-w-0 flex-1 items-center gap-3 rounded-lg pl-2 text-left"
        >
          <span
            className={cx(
              'tnum grid h-6 w-6 shrink-0 place-items-center rounded-full text-micro font-semibold transition-colors duration-pop',
              next ? 'bg-accent text-paper' : done ? 'text-ink' : 'text-ink-faint',
            )}
          >
            {n}
          </span>
          <span className="min-w-0 flex-1 py-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span
                className={cx(
                  'tnum',
                  done || typed ? 'text-title font-semibold text-ink' : 'text-body text-ink-muted',
                )}
              >
                {known ? setText(preview) : typed ? 'Faltan las repeticiones' : 'Apunta kilos y repeticiones'}
              </span>
              {vs && (
                <span className={cx('tnum shrink-0 text-micro font-medium', vs.better ? 'text-good-ink' : 'text-ink-faint')}>
                  {vs.text}
                </span>
              )}
              {record && <Icon name="trofeo" className="stamp h-3.5 w-3.5 self-center text-accent" />}
            </span>
            {open && !done && (
              <span className="tnum block truncate text-micro text-ink-faint">
                {origin}
                {typed && suggestion && `, ${setText(suggestion)}`}
              </span>
            )}
            {done && set.sideRestSec != null && (
              <span className="tnum block text-micro text-ink-faint">
                {clock(set.sideRestSec)} entre {limbs(ex)}
              </span>
            )}
          </span>
          {done && (set.rir != null || (set.partials ?? 0) > 0) && (
            <span className="tnum shrink-0 pr-1 text-right text-micro text-ink-muted">
              {set.rir != null && `RIR ${set.rir >= 4 ? '4+' : set.rir}`}
              {(set.partials ?? 0) > 0 && <span className="block text-ink-faint">+{set.partials} parc.</span>}
            </span>
          )}
        </button>

        {!(oneByOne && open && !done) && (
          <Tick
            state={done ? 'si' : (set.sideDone ?? 'no')}
            strong={next}
            label={done ? `Desmarcar la serie ${n}` : `Marcar la serie ${n} como hecha`}
            onClick={() => {
              if (!done) return onMark(exIdx, i);
              haptic(6);
              uncompleteSet(exIdx, i);
            }}
          />
        )}
      </div>

      {open && (
        <div className="unfold pb-2 pl-2 pr-1 pt-1">
          {!sides && !set.right ? (
            <div className="grid grid-cols-2 gap-2">{fields('izq', '', `la serie ${n}`)}</div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {(['izq', 'der'] as const).map((side) => (
                <div
                  key={side}
                  className={cx('grid items-center gap-2', oneByOne && !done ? 'grid-cols-[1fr_1fr_2.75rem]' : 'grid-cols-2')}
                >
                  {fields(side, side === 'izq' ? 'Izq.' : 'Der.', `la serie ${n}, ${sideName(ex, side)}`)}
                  {oneByOne && !done && (
                    <Tick
                      state={set.sideDone === side ? 'si' : 'no'}
                      strong={next && set.sideDone !== side}
                      label={`Marcar ${sideName(ex, side)} de la serie ${n}`}
                      onClick={() => set.sideDone !== side && onMark(exIdx, i, side)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {done && (justDone || open) && <Effort set={set} exIdx={exIdx} i={i} />}
    </div>
  );
}

/* ── Ejercicio ───────────────────────────────────────────────────────────── */

export type ExerciseCardProps = {
  ex: LoggedExercise;
  exIdx: number;
  reference: Reference | null;
  /** Mejor 1RM estimado hasta hoy, para señalar la serie que lo bate. */
  record: number | null;
  /** Serie abierta con sus campos, si está en este ejercicio. */
  open: number | null;
  /** Serie que toca ahora, si está en este ejercicio. */
  next: number | null;
  /** La última marcada de todo el entreno, si está en este ejercicio. */
  justDone: number | null;
  /** Descanso ya parado y a la espera de que se marque la serie que toca. */
  waiting: number | null;
  /** Serie que acaba de batir la marca. */
  flash: string | null;
  /** La primera serie del entreno no tiene un descanso delante. */
  firstSet: boolean;
  rule: RestRule;
  step: number;
  routineId?: string;
  onOpen: (exIdx: number, setIdx: number | null) => void;
  onMark: (exIdx: number, setIdx: number, side?: Side) => void;
  onMenu: (exIdx: number) => void;
  register: (exIdx: number, setIdx: number, el: HTMLElement | null) => void;
};

/**
 * Un ejercicio dentro del entreno.
 *
 * Todas las series se ven de un vistazo y solo una está abierta con sus
 * campos: la que toca, o la que se haya tocado para corregirla. Va memorizado
 * porque en una sesión hay seis o siete, y marcar una serie solo cambia una.
 */
export const ExerciseCard = memo(function ExerciseCard({
  ex,
  exIdx,
  reference,
  record,
  open,
  next,
  justDone,
  waiting,
  flash,
  firstSet,
  rule,
  step,
  routineId,
  onOpen,
  onMark,
  onMenu,
  register,
}: ExerciseCardProps) {
  const sides = bySides(ex);
  const done = ex.sets.filter((s) => s.done).length;
  const complete = done > 0 && done === ex.sets.length;

  if (ex.skipped) {
    return (
      <section data-glide className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body font-medium text-ink-muted">{ex.name}</h2>
          <p className="text-micro text-ink-faint">Hoy no lo haces. La rutina no cambia.</p>
        </div>
        <Button
          size="sm"
          variant="quiet"
          onClick={() => {
            haptic(8);
            toggleSkip(exIdx);
          }}
        >
          Recuperar
        </Button>
      </section>
    );
  }

  /* El mejor de hoy, y solo si pasa del de siempre: con el margen que separa
     un récord de un redondeo. */
  const top = Math.max(0, ...ex.sets.filter((s) => s.done).map(setE1RM));
  const beats = record != null && record > 0 && top > record * 1.005;
  const between = (i: number) => (i === 0 ? 'entre ejercicios' : 'entre series');

  return (
    <section data-glide aria-label={ex.name} className="card px-3 pb-3 pt-3.5">
      <header className="flex items-start gap-3 pb-2 pl-1.5">
        <button type="button" onClick={() => onMenu(exIdx)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <ExerciseThumb id={ex.exerciseId} size="md" play={next == null ? null : ex.exerciseId} />
          <span className="min-w-0 flex-1 pt-0.5">
            <span className="block text-title font-semibold leading-snug text-ink">{ex.name}</span>
            <span className="mt-1 block text-caption text-ink-muted">
              {ex.muscles.map((m) => MUSCLE_LABEL[m.muscle]).join(', ')}
            </span>
            <span className="tnum mt-0.5 flex items-center gap-1 text-caption text-ink-faint">
              {complete ? (
                <span className="flex items-center gap-1 font-medium text-accent-deep">
                  <Icon name="hecho" className="h-3 w-3" /> Hecho
                </span>
              ) : (
                `De ${ex.repRange[0]} a ${ex.repRange[1]} repeticiones`
              )}
            </span>
          </span>
        </button>
        <IconButton icon="opciones" label={`Opciones de ${ex.name}`} onClick={() => onMenu(exIdx)} className="-mr-1 -mt-1.5" />
      </header>

      {ex.sets.map((set, i) => {
        const wait = waiting != null && next === i && set.restSec == null ? fromClock(waiting, rule) : null;
        const shownRest = wait ?? set;
        const first = firstSet && i === 0;
        return (
          <div key={set.id} data-glide>
            {!first && (shownRest.restSec != null || set.done) && (
              <RestLine set={shownRest} between={between(i)} onChange={(sec) => setRest(exIdx, i, sec)} />
            )}
            <SetRow
              ex={ex}
              exIdx={exIdx}
              set={set}
              i={i}
              sides={sides}
              reference={reference}
              suggestion={suggestionFor(ex, i, reference)}
              open={open === i}
              next={next === i}
              justDone={justDone === i}
              flash={flash === set.id}
              record={beats && set.done && setE1RM(set) === top}
              step={step}
              routineId={routineId}
              onOpen={onOpen}
              onMark={onMark}
              register={register}
            />
          </div>
        );
      })}

      <footer data-glide className="flex flex-wrap items-center gap-1.5 pl-1.5 pt-2">
        {sides && (
          <>
            <ToggleChip on icon="lados" onChange={() => setPerSide(exIdx, false)}>
              Por lados
            </ToggleChip>
            <ToggleChip on={!!ex.sideRest} icon="reloj" onChange={(v) => setSideRest(exIdx, v)}>
              Descanso entre {limbs(ex)}
            </ToggleChip>
          </>
        )}
        <Button
          size="sm"
          variant="quiet"
          icon="mas"
          className="px-2.5"
          onClick={() => {
            haptic(8);
            addSet(exIdx);
          }}
        >
          Serie
        </Button>
        <Button
          size="sm"
          variant="quiet"
          icon="menos"
          className="px-2.5"
          disabled={ex.sets.length <= 1}
          aria-label="Quitar la última serie"
          onClick={() => {
            haptic(8);
            removeSet(exIdx, ex.sets.length - 1);
          }}
        >
          Quitar
        </Button>
      </footer>
    </section>
  );
});
