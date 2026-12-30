import { daysBetween } from './format';
import { isFilled, setReps } from './metrics';
import { fillFrom, referenceFor, suggestionFor } from './reference';
import { applyRuleToSession, byHand, fromClock } from './rest';
import { activeRoutine, catalogName, makeExercise, restDay, withDays, type CatalogId } from './routine';
import { bySides, hasStarted } from './session';
import { flushNow, getStore, snapshotNow, update } from './storage';
import type {
  Day,
  Exercise,
  ExercisePrefs,
  LoggedExercise,
  LoggedSet,
  RestRule,
  Routine,
  Session,
  Settings,
  Store,
} from './types';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptySet(): LoggedSet {
  return { id: uid(), weight: 0, reps: 0, restSec: null, at: 0, done: false, rir: null };
}

/**
 * Congela un ejercicio de la rutina dentro de la sesión. Se copia en vez de
 * referenciarse porque la rutina se puede editar después y el histórico no
 * debe reescribirse solo.
 *
 * Las series empiezan vacías: lo que se ve en gris es la propuesta del ciclo
 * anterior, y se queda escrito al marcarlas.
 */
function snapshot(ex: Exercise, prefs: ExercisePrefs = {}): LoggedExercise {
  return {
    exerciseId: ex.id,
    name: ex.name,
    muscles: ex.muscles.map((m) => ({ ...m })),
    loadKind: ex.loadKind,
    repRange: [...ex.repRange] as [number, number],
    sets: Array.from({ length: ex.plannedSets }, emptySet),
    skipped: false,
    ...(prefs.perSide != null ? { perSide: prefs.perSide } : {}),
    ...(prefs.sideRest ? { sideRest: true } : {}),
  };
}

/* ── Dónde estoy en el ciclo ─────────────────────────────────────────────── */

export type CycleState = {
  routine: Routine;
  day: Day;
  trainedToday: boolean;
  /** Último entreno, sea de la rutina que sea. */
  lastSession: Session | null;
  daysSinceLast: number | null;
};

/**
 * Qué toca hoy. Se calcula, no se guarda en ninguna parte.
 *
 * El ciclo arranca donde lo dejaste —el día de tu última sesión— y avanza uno.
 * A partir de ahí, cada día de calendario de más solo sirve para **gastar días
 * de descanso**: en cuanto llega a un día de entreno, el ciclo se para y te
 * espera ahí, den igual los días que pasen.
 *
 * Esto es lo que hace que un viaje o una semana de exámenes no te salten
 * entrenos. El descanso, en cambio, sí pasa solo: es un día del calendario, no
 * una tarea pendiente, y no tendría sentido tener que marcarlo.
 *
 * Cada rutina lleva su propia cuenta. Una semana en el pueblo no mueve el
 * ciclo de siempre: al volver sigue por donde iba.
 */
export function cycleState(store: Store, now = Date.now()): CycleState {
  const routine = activeRoutine(store);
  const days = routine.days;
  const first = days[0] as Day;

  const ordered = [...store.sessions].sort((a, b) => b.start - a.start);
  const lastSession = ordered[0] ?? null;
  const own = ordered.find((s) => days.some((d) => d.id === s.dayId));
  const daysSinceLast = lastSession ? daysBetween(lastSession.start, now) : null;
  const trainedToday = daysSinceLast === 0;
  if (!own) return { routine, day: first, trainedToday, lastSession, daysSinceLast };

  /* Del día que acabas de entrenar siempre se sale: lo hiciste. */
  let i = (days.findIndex((d) => d.id === own.dayId) + 1) % days.length;
  let budget = Math.max(1, daysBetween(own.start, now)) - 1;

  /* Y cada día de más se come un descanso, nunca un entreno. El tope de
     vueltas es por si alguien deja una rutina entera de días libres: sin él,
     un año sin aparecer daría trescientas sesenta y cinco vueltas en balde. */
  for (let guard = 0; guard < days.length && budget > 0 && (days[i] as Day).rest; guard++) {
    i = (i + 1) % days.length;
    budget -= 1;
  }

  return { routine, day: days[i] as Day, trainedToday, lastSession, daysSinceLast };
}

/* ── Sesión ──────────────────────────────────────────────────────────────── */

export function startSession(dayId: string): void {
  update((s) => {
    if (s.active) return s;
    const routine = s.routines.find((r) => r.days.some((d) => d.id === dayId));
    const day = routine?.days.find((d) => d.id === dayId);
    if (!routine || !day) return s;
    const active: Session = {
      id: uid(),
      routineId: routine.id,
      dayId: day.id,
      dayIndex: day.index,
      dayName: day.name,
      start: Date.now(),
      end: null,
      exercises: day.exercises.map((ex) => snapshot(ex, s.prefs[ex.id])),
      feel: null,
    };
    return { ...s, active };
  });
}

/** Una serie a la que le falta un brazo se guarda con el que sí se hizo: se
 *  acabó el entreno, no la serie. */
function settleSide(set: LoggedSet): LoggedSet {
  if (!set.sideDone) return set;
  const { sideDone, ...rest } = set;
  return sideDone === 'izq'
    ? { ...rest, done: true, right: null }
    : { ...rest, done: true, weight: 0, reps: 0 };
}

/** Cierra la sesión y la manda al histórico. Devuelve el id para poder abrir
 *  el análisis justo después. */
export function finishSession(feel: number | null, note?: string): string | null {
  const active = getStore().active;
  if (!active) return null;
  const id = active.id;
  update((s) => {
    if (!s.active) return s;
    const closed: Session = {
      ...s.active,
      end: Date.now(),
      feel,
      ...(note ? { note } : {}),
      /* Las series a medio rellenar no entran: contarían como cero peso y
         ensuciarían el tonelaje del grupo. */
      exercises: s.active.exercises.map((ex) => ({ ...ex, sets: ex.sets.map(settleSide).filter(isFilled) })),
    };
    return { ...s, active: null, sessions: [closed, ...s.sessions] };
  });
  flushNow();
  void snapshotNow('entreno');
  return id;
}

/** Descarta el entreno en curso. Lo devuelve por si hay que recuperarlo. */
export function discardSession(): Session | null {
  const { active } = getStore();
  update((s) => ({ ...s, active: null }));
  return active;
}

export function resumeSession(session: Session): void {
  update((s) => (s.active ? s : { ...s, active: session }));
}

/** Borra un entreno del histórico. Lo devuelve por si hay que deshacerlo. */
export function deleteSession(id: string): Session | null {
  const gone = getStore().sessions.find((x) => x.id === id) ?? null;
  update((s) => ({ ...s, sessions: s.sessions.filter((x) => x.id !== id) }));
  return gone;
}

function withActive(fn: (a: Session) => Session) {
  update((s) => (s.active ? { ...s, active: fn(s.active) } : s));
}

function mapExercise(a: Session, exIdx: number, fn: (e: LoggedExercise) => LoggedExercise): Session {
  return { ...a, exercises: a.exercises.map((e, i) => (i === exIdx ? fn(e) : e)) };
}

function mapSet(exIdx: number, setIdx: number, fn: (s: LoggedSet) => LoggedSet): void {
  withActive((a) => mapExercise(a, exIdx, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === setIdx ? fn(s) : s)) })));
}

export function patchSet(exIdx: number, setIdx: number, patch: Partial<LoggedSet>): void {
  mapSet(exIdx, setIdx, (s) => ({ ...s, ...patch }));
}

/** Lo que se propone para una serie de la sesión en curso. */
function suggested(exIdx: number, setIdx: number) {
  const store = getStore();
  const ex = store.active?.exercises[exIdx];
  if (!store.active || !ex) return null;
  return suggestionFor(ex, setIdx, referenceFor(store, ex.exerciseId, store.active.dayId, store.active.id));
}

/** Deja un ejercicio como estaba. Es lo que hay detrás de «Deshacer». */
export function restoreExercise(exIdx: number, ex: LoggedExercise): void {
  withActive((a) => mapExercise(a, exIdx, (now) => (now.exerciseId === ex.exerciseId ? ex : now)));
}

/**
 * Marca de golpe las series que quedan de un ejercicio, con lo del ciclo
 * anterior. Devuelve cuántas.
 *
 * El reloj solo puede haber medido el descanso de la primera. Las demás se
 * apuntan como lo que son, un olvido: descanso cero, que la regla convierte en
 * el de siempre.
 */
export function markRemaining(exIdx: number, measured: number | null): number {
  const sets = getStore().active?.exercises[exIdx]?.sets ?? [];
  let n = 0;
  for (const [i, set] of sets.entries()) {
    if (set.done) continue;
    if (markSet(exIdx, i, n === 0 ? measured : 0)) n += 1;
  }
  return n;
}

/** Si hay con qué dejarla escrita: o la has rellenado tú o hay de dónde copiar.
 *  Se pregunta antes de marcar, porque marcar gasta el descanso medido. */
export function canMark(exIdx: number, setIdx: number): boolean {
  const ex = getStore().active?.exercises[exIdx];
  const set = ex?.sets[setIdx];
  return !!ex && !!set && setReps(fillFrom(set, suggested(exIdx, setIdx), bySides(ex))) > 0;
}

/**
 * Marca una serie como hecha y rellena lo que falte con el ciclo anterior.
 *
 * `measured` es lo que ha marcado el reloj desde la serie anterior. Se guarda
 * en la que acaba de terminar porque es el descanso *previo* a ella, también
 * en la primera de cada ejercicio: ese es el de esperar a que se libere la
 * máquina, que es el que más varía.
 *
 * Devuelve falso si no hay con qué rellenarla: ni la has escrito tú ni se ha
 * hecho antes. Entonces no se marca nada, y la pantalla pide las repeticiones.
 */
export function markSet(exIdx: number, setIdx: number, measured: number | null, sideRest: number | null = null): boolean {
  const store = getStore();
  const active = store.active;
  const ex = active?.exercises[exIdx];
  const set = ex?.sets[setIdx];
  if (!active || !ex || !set) return false;

  const filled = fillFrom(set, suggested(exIdx, setIdx), bySides(ex));
  if (setReps(filled) <= 0) return false;
  if (set.sideDone && !(set.sideDone === 'izq' ? filled.right?.reps : filled.reps)) return false;

  const first = !hasStarted(active);
  /* Si el descanso ya se apuntó al parar el reloj, o a mano, se respeta. */
  const rest = first ? {} : set.restSec != null ? {} : fromClock(measured, store.settings.restRule);
  mapSet(exIdx, setIdx, () => ({
    ...filled,
    ...rest,
    ...(sideRest != null ? { sideRestSec: Math.round(sideRest) } : {}),
    sideDone: null,
    done: true,
    at: Date.now(),
  }));
  return true;
}

/**
 * El primer brazo está hecho y falta el otro. Rellena los dos lados —el que
 * queda se puede corregir— y deja la serie a medias.
 */
export function markSide(exIdx: number, setIdx: number, side: 'izq' | 'der', measured: number | null): boolean {
  const store = getStore();
  const active = store.active;
  const set = active?.exercises[exIdx]?.sets[setIdx];
  if (!active || !set) return false;
  const filled = fillFrom(set, suggested(exIdx, setIdx), true);
  if ((side === 'izq' ? filled.reps : (filled.right?.reps ?? 0)) <= 0) return false;

  const first = !hasStarted(active);
  const rest = first || set.restSec != null ? {} : fromClock(measured, store.settings.restRule);
  mapSet(exIdx, setIdx, () => ({ ...filled, ...rest, sideDone: side }));
  return true;
}

/** Repeticiones que quedaban en la recámara. */
export function setRir(exIdx: number, setIdx: number, rir: number | null): void {
  patchSet(exIdx, setIdx, { rir });
}

export function setPartials(exIdx: number, setIdx: number, partials: number): void {
  patchSet(exIdx, setIdx, { partials: partials > 0 ? partials : null });
}

/**
 * Corrige a mano el descanso previo a una serie.
 *
 * El cronómetro es lo cómodo cuando uno se acuerda de darle, pero olvidarse es
 * lo normal, y un descanso mal apuntado no es un hueco: el algoritmo lo usa
 * para separar la mejora real del efecto del descanso. Poder escribirlo
 * después es lo que evita que una sesión entera quede mal medida.
 */
export function setRest(exIdx: number, setIdx: number, seconds: number | null): void {
  patchSet(exIdx, setIdx, byHand(seconds));
}

function remember(exIdx: number, patch: ExercisePrefs): void {
  update((s) => {
    const id = s.active?.exercises[exIdx]?.exerciseId;
    return id ? { ...s, prefs: { ...s.prefs, [id]: { ...s.prefs[id], ...patch } } } : s;
  });
}

/** Empieza o deja de apuntar el ejercicio lado a lado, y se acuerda para la
 *  próxima vez. */
export function setPerSide(exIdx: number, perSide: boolean): void {
  withActive((a) =>
    mapExercise(a, exIdx, (e) => ({
      ...e,
      perSide,
      sets: perSide
        ? /* Las ya marcadas no se tocan: doblarles el tonelaje a posteriori
             sería reescribir lo apuntado. Las demás copian el lado izquierdo
             si tenía algo escrito; si no, ya se rellenarán al marcarlas. */
          e.sets.map((x) =>
            x.done || x.right || !(x.weight || x.reps) ? x : { ...x, right: { weight: x.weight, reps: x.reps } },
          )
        : /* Solo se descarta la propuesta de las series pendientes. */
          e.sets.map((x) => (x.done || x.sideDone ? settleSide(x) : { ...x, right: null })),
    })),
  );
  remember(exIdx, { perSide });
}

/** Mide, o deja de medir, el descanso entre un brazo y el otro. */
export function setSideRest(exIdx: number, on: boolean): void {
  withActive((a) =>
    mapExercise(a, exIdx, (e) => ({
      ...e,
      sideRest: on,
      sets: on ? e.sets : e.sets.map(settleSide),
    })),
  );
  remember(exIdx, { sideRest: on });
}

export function uncompleteSet(exIdx: number, setIdx: number): void {
  patchSet(exIdx, setIdx, { done: false, at: 0, sideDone: null });
}

export function addSet(exIdx: number): void {
  withActive((a) => mapExercise(a, exIdx, (e) => ({ ...e, sets: [...e.sets, emptySet()] })));
}

export function removeSet(exIdx: number, setIdx: number): void {
  withActive((a) => mapExercise(a, exIdx, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== setIdx) })));
}

export function toggleSkip(exIdx: number): void {
  withActive((a) => mapExercise(a, exIdx, (e) => ({ ...e, skipped: !e.skipped })));
}

/** Añade un ejercicio suelto solo a la sesión de hoy, sin tocar la rutina. */
export function addExerciseToSession(catalogId: CatalogId | string, sets = 2): void {
  update((s) =>
    s.active
      ? {
          ...s,
          active: { ...s.active, exercises: [...s.active.exercises, snapshot(makeExercise(catalogId, sets), s.prefs[catalogId])] },
        }
      : s,
  );
}

function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return list;
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item);
  return next;
}

export function moveExerciseInSession(from: number, to: number): void {
  withActive((a) => ({ ...a, exercises: moved(a.exercises, from, to) }));
}

/* ── Rutinas ─────────────────────────────────────────────────────────────── */

/** Cambia de rutina. No toca nada más: cada una recuerda por dónde iba. */
export function switchRoutine(id: string): void {
  update((s) => (s.routineId === id || !s.routines.some((r) => r.id === id) ? s : { ...s, routineId: id }));
}

function mapRoutine(s: Store, id: string, fn: (r: Routine) => Routine): Store {
  return { ...s, routines: s.routines.map((r) => (r.id === id ? fn(r) : r)) };
}

/** Los identificadores de día son únicos entre rutinas: con el día basta. */
function mapDay(s: Store, dayId: string, fn: (d: Day) => Day): Store {
  return {
    ...s,
    routines: s.routines.map((r) =>
      r.days.some((d) => d.id === dayId) ? { ...r, days: r.days.map((d) => (d.id === dayId ? fn(d) : d)) } : r,
    ),
  };
}

export function renameRoutine(id: string, name: string): void {
  update((s) => mapRoutine(s, id, (r) => ({ ...r, name: name.trim() || r.name })));
}

/** Copia una rutina para partir de ella. Los días estrenan identificador: si
 *  no, las dos compartirían histórico y posición en el ciclo. */
export function duplicateRoutine(id: string, name: string): string | null {
  const from = getStore().routines.find((r) => r.id === id);
  if (!from) return null;
  const copy: Routine = {
    ...from,
    id: `r-${uid()}`,
    name: name.trim() || `${from.name} (copia)`,
    days: from.days.map((d) => ({ ...d, id: `d-${uid()}` })),
  };
  update((s) => ({ ...s, routines: [...s.routines, copy] }));
  return copy.id;
}

/** Deja una rutina como estaba: es lo que hay detrás de cada «Deshacer». Si ya
 *  no existe, vuelve a su sitio. */
export function restoreRoutine(routine: Routine, at: number, inUse: boolean): void {
  update((s) => {
    const routines = s.routines.some((r) => r.id === routine.id)
      ? s.routines.map((r) => (r.id === routine.id ? routine : r))
      : [...s.routines.slice(0, at), routine, ...s.routines.slice(at)];
    return { ...s, routines, routineId: inUse ? routine.id : s.routineId };
  });
}

/** Quita una rutina. Los entrenos hechos con ella se quedan en el histórico. */
export function deleteRoutine(id: string): void {
  update((s) => {
    if (s.routines.length <= 1) return s;
    const routines = s.routines.filter((r) => r.id !== id);
    return { ...s, routines, routineId: s.routineId === id ? (routines[0] as Routine).id : s.routineId };
  });
}

/** Mete un día detrás de otro: de descanso, o de entreno por rellenar. */
export function addDay(routineId: string, after: number, rest: boolean): void {
  update((s) =>
    mapRoutine(s, routineId, (r) => {
      const id = `d-${uid()}`;
      const fresh: Day = rest ? restDay(id) : { id, index: 0, name: 'Día nuevo', short: 'Extra', rest: false, exercises: [] };
      const days = [...r.days];
      days.splice(after + 1, 0, fresh);
      return withDays(r, days);
    }),
  );
}

export function removeDay(dayId: string): void {
  update((s) => ({
    ...s,
    routines: s.routines.map((r) =>
      r.days.length > 1 && r.days.some((d) => d.id === dayId) ? withDays(r, r.days.filter((d) => d.id !== dayId)) : r,
    ),
  }));
}

export function moveDay(routineId: string, from: number, to: number): void {
  update((s) => mapRoutine(s, routineId, (r) => withDays(r, moved(r.days, from, to))));
}

export function setPlannedSets(dayId: string, exIdx: number, sets: number): void {
  const n = Math.max(1, Math.min(10, Math.round(sets)));
  update((s) =>
    mapDay(s, dayId, (d) => ({
      ...d,
      exercises: d.exercises.map((e, i) => (i === exIdx ? { ...e, plannedSets: n } : e)),
    })),
  );
}

export function removeExerciseFromDay(dayId: string, exIdx: number): void {
  update((s) => mapDay(s, dayId, (d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== exIdx) })));
}

export function addExerciseToDay(dayId: string, catalogId: CatalogId | string, sets = 2): void {
  update((s) => mapDay(s, dayId, (d) => ({ ...d, exercises: [...d.exercises, makeExercise(catalogId, sets)] })));
}

export function moveExerciseInDay(dayId: string, from: number, to: number): void {
  update((s) => mapDay(s, dayId, (d) => ({ ...d, exercises: moved(d.exercises, from, to) })));
}

export function renameDay(dayId: string, name: string): void {
  update((s) => mapDay(s, dayId, (d) => ({ ...d, name: name.trim() || d.name })));
}

export function toggleRestDay(dayId: string): void {
  update((s) => mapDay(s, dayId, (d) => ({ ...d, rest: !d.rest, short: !d.rest ? 'Off' : d.short })));
}

/* ── Ajustes e histórico ─────────────────────────────────────────────────── */

export function updateSettings(patch: Partial<Settings>): void {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
}

/** Cambia la regla de los descansos olvidados y la vuelve a pasar por todo el
 *  histórico. Se puede deshacer: lo que midió el reloj sigue guardado. */
export function updateRestRule(patch: Partial<RestRule>): void {
  update((s) => {
    const restRule = { ...s.settings.restRule, ...patch };
    return {
      ...s,
      settings: { ...s.settings, restRule },
      sessions: s.sessions.map((x) => applyRuleToSession(x, restRule)),
      active: s.active ? applyRuleToSession(s.active, restRule) : null,
    };
  });
}

/** Añade sesiones importadas sin pisar las que ya existen con el mismo id. */
export function addSessions(incoming: Session[]): number {
  let added = 0;
  update((s) => {
    const known = new Set(s.sessions.map((x) => x.id));
    const fresh = incoming.filter((x) => !known.has(x.id));
    added = fresh.length;
    if (!added) return s;
    return { ...s, sessions: [...fresh, ...s.sessions].sort((a, b) => b.start - a.start) };
  });
  return added;
}

/** Nombre legible de un ejercicio del catálogo, para los selectores. */
export const exerciseName = catalogName;
