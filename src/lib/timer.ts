/**
 * Cronómetro de descanso.
 *
 * Cuenta hacia arriba y sin objetivo: en un gimnasio lleno el descanso lo
 * decide la cola de la prensa, no una cifra configurada, así que el reloj
 * informa y lo paras tú cuando vas a la siguiente serie.
 *
 * Vive fuera de React y se guarda en localStorage porque tiene que sobrevivir
 * a que se bloquee el móvil, se cierre la pestaña o Android mate la app en
 * segundo plano: se apunta el instante de arranque y el tiempo transcurrido
 * se deduce del reloj, nunca de un contador que se incrementa. Así no se
 * pierde ni un segundo aunque el navegador congele los temporizadores.
 */
import { isDemo, subscribe } from './storage';

const KEY = 'gym-tracking:timer';

export type Slot = { exIdx: number; setIdx: number };

/** Entre una serie y la siguiente, o entre un brazo y el otro. */
export type RestKind = 'series' | 'brazos';

export type TimerSnapshot = {
  startedAt: number | null;
  kind: RestKind;
  /** Qué serie va a rellenar este descanso, para volver a ella. */
  slot: Slot | null;
  /**
   * Descanso ya medido y a la espera de que se marque la serie siguiente.
   *
   * Existe porque parar el cronómetro y marcar la serie son dos gestos
   * distintos: se pulsa «Listo» al levantarse de la máquina y la serie se
   * marca al terminarla, medio minuto después. Sin esto, ese descanso —que
   * está medido— se perdería.
   */
  pending: { sec: number; kind: RestKind } | null;
};

const EMPTY: TimerSnapshot = { startedAt: null, kind: 'series', slot: null, pending: null };

let state: TimerSnapshot = isDemo() ? { ...EMPTY } : load();
const listeners = new Set<() => void>();

/* El ejemplo tiene su propio reloj. Al salir, el real sigue contando
   desde el instante en que se dejó, también si se recargó la pestaña. */
let example = isDemo();
subscribe(() => {
  if (example === isDemo()) return;
  example = isDemo();
  state = example ? { ...EMPTY } : load();
  for (const listener of listeners) listener();
});

function load(): TimerSnapshot {
  if (typeof localStorage === 'undefined') return { ...EMPTY };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const p = JSON.parse(raw) as Partial<Omit<TimerSnapshot, 'pending'>> & { pending?: number | TimerSnapshot['pending'] };
    return {
      startedAt: p.startedAt ?? null,
      kind: p.kind ?? 'series',
      slot: p.slot ?? null,
      /* Antes solo había un tipo de descanso y se guardaba el número suelto. */
      pending: typeof p.pending === 'number' ? { sec: p.pending, kind: 'series' } : (p.pending ?? null),
    };
  } catch {
    return { ...EMPTY };
  }
}

function commit(next: TimerSnapshot) {
  state = next;
  try {
    if (!example) localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* sin almacenamiento: el cronómetro sigue funcionando en memoria */
  }
  for (const l of listeners) l();
}

export function getTimer(): TimerSnapshot {
  return state;
}

export function subscribeTimer(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function startRest(slot: Slot | null = null, kind: RestKind = 'series'): void {
  /* Un descanso nuevo invalida el anterior sin consumir: si no se marcó la
     serie, ese tiempo ya no corresponde a nada. */
  commit({ startedAt: Date.now(), kind, slot, pending: null });
}

export function stopRest(): number {
  const sec = Math.round(elapsedSec());
  commit({ ...state, startedAt: null, slot: null, pending: { sec, kind: state.kind } });
  return sec;
}

/**
 * El descanso que precede a lo que se acaba de marcar: el que sigue corriendo
 * o, si se paró a mano con «Listo», el que quedó pendiente. Lo da por gastado.
 */
export function takeRest(kind: RestKind): number | null {
  if (state.startedAt && state.kind === kind) {
    const sec = Math.round(elapsedSec());
    commit({ ...EMPTY });
    return sec;
  }
  const { pending } = state;
  if (pending?.kind !== kind) return null;
  commit({ ...state, pending: null });
  return pending.sec;
}

export function clearTimer(): void {
  commit({ ...EMPTY });
}

export function elapsedSec(now = Date.now()): number {
  if (!state.startedAt) return 0;
  return Math.max(0, (now - state.startedAt) / 1000);
}
