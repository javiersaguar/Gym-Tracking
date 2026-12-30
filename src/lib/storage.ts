import { applyRuleToSession, REST_RULE } from './rest';
import {
  activeRoutine,
  defaultRoutine,
  defaultRoutines,
  MAIN_ROUTINE,
  seedReferences,
  upgradeRoutine,
  useMachineLaterals,
  VILLAGE_ROUTINE,
  villageRoutine,
  withDays,
} from './routine';
import { saveSnapshot, type SnapshotReason } from './snapshots';
import type { LoggedExercise, Routine, Session, Settings, Store } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Dónde viven los datos
 *
 * Todo está en localStorage. Es síncrono, no pide permisos y no necesita red:
 * exactamente lo que hace falta en un sótano sin cobertura.
 *
 * Hay dos claves para que apuntar una serie cueste poco: el histórico entero
 * solo se vuelve a escribir cuando cambia, y durante el entreno se guarda
 * únicamente la sesión en curso, que son cuatro kilobytes.
 *
 * **Las versiones anteriores escribían en otra clave, y esa no se toca.** Al
 * actualizar se lee, se traduce y se guarda en la nueva; la antigua se queda
 * tal cual, como copia. Actualizar la app no puede borrar un entreno porque
 * nunca escribe encima de lo que había.
 * ──────────────────────────────────────────────────────────────────────── */

const KEY = 'gym-tracking:v3';
const ACTIVE_KEY = 'gym-tracking:v3:entreno';
/** La de las versiones 1 y 2. Solo se lee. */
const LEGACY_KEY = 'gym-tracking:v1';
export const VERSION = 4;

export const DEFAULT_SETTINGS: Settings = {
  weightStep: 2.5,
  keepAwake: true,
  backupEvery: 8,
  lastBackupCount: 0,
  restRule: REST_RULE,
  theme: 'auto',
  dimOnRest: true,
};

function emptyStore(): Store {
  return {
    version: VERSION,
    routines: defaultRoutines(),
    routineId: MAIN_ROUTINE,
    sessions: [],
    active: null,
    seedRefs: seedReferences(),
    prefs: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

/* ── Traducir lo guardado al modelo de hoy ───────────────────────────────── */

/** Lo que puede haber en disco: la forma actual o la de las versiones 1 y 2,
 *  que solo tenían una rutina. */
type Stored = Partial<Store> & { routine?: Routine };

type OldExercise = LoggedExercise & { targetRest?: number };

function cleanSession(s: Session): Session {
  return {
    ...s,
    routineId: s.routineId ?? MAIN_ROUTINE,
    exercises: (s.exercises ?? []).map((ex) => {
      const { targetRest: _drop, ...rest } = ex as OldExercise;
      return { ...rest, sets: (ex.sets ?? []).map((set) => ({ ...set, rir: set.rir ?? null })) };
    }),
  };
}

function cleanRoutine(r: Routine): Routine {
  return {
    ...r,
    days: (r.days ?? []).map((d) => ({
      ...d,
      exercises: (d.exercises ?? []).map((ex) => {
        const { targetRest: _drop, ...rest } = ex as typeof ex & { targetRest?: number };
        return rest;
      }),
    })),
  };
}

/**
 * Sube cualquier copia a la versión actual. Todo lo que no conoce lo deja
 * como estaba, y lo que falta entra con su valor por defecto.
 *
 *   v2  quitó el descanso objetivo y añadió el RIR.
 *   v3  varias rutinas, el origen de cada descanso y el descanso entre brazos.
 *   v4  laterales en máquina en la rutina principal, con las mismas claves de guardado.
 */
export function migrate(parsed: Stored): Store {
  const base = emptyStore();
  const old = (parsed.version ?? 1) < 3 || !parsed.routines?.length;

  const settings: Settings = {
    ...base.settings,
    ...(parsed.settings ?? {}),
    restRule: { ...base.settings.restRule, ...(parsed.settings?.restRule ?? {}) },
  };

  let routines: Routine[];
  if (old) {
    const stored = parsed.routine ? cleanRoutine(parsed.routine) : null;
    routines = [stored?.days.length ? upgradeRoutine(stored) : defaultRoutine(), villageRoutine()];
  } else {
    routines = (parsed.routines as Routine[]).map(cleanRoutine).filter((r) => r.days.length > 0);
    if (!routines.length) routines = base.routines;
  }

  if ((parsed.version ?? 1) < 4) routines = routines.map(useMachineLaterals);

  /* Los descansos de menos de un minuto del histórico también eran olvidos.
     Lo que midió el reloj se queda guardado al lado. */
  const fix = (s: Session) => (old ? applyRuleToSession(cleanSession(s), settings.restRule) : cleanSession(s));

  const routineId = parsed.routineId && routines.some((r) => r.id === parsed.routineId) ? parsed.routineId : MAIN_ROUTINE;
  return {
    ...parsed,
    routine: undefined,
    version: VERSION,
    routines,
    routineId: routines.some((r) => r.id === routineId) ? routineId : (routines[0] as Routine).id,
    sessions: (parsed.sessions ?? []).map(fix),
    active: parsed.active ? fix(parsed.active) : null,
    seedRefs: parsed.seedRefs ?? base.seedRefs,
    prefs: parsed.prefs ?? {},
    settings,
  } as Store;
}

/* ── Leer ────────────────────────────────────────────────────────────────── */

/** Huella barata de un texto, para saber si ha cambiado (FNV-1a y longitud). */
function print(raw: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${raw.length}-${(h >>> 0).toString(36)}`;
}

function parse(key: string): Stored | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as Stored;
    return value && typeof value === 'object' ? value : null;
  } catch {
    /* Un JSON roto no puede dejar la app en blanco para siempre: se guarda a
       un lado por si se puede rescatar a mano, y se sigue. */
    try {
      if (raw) localStorage.setItem(`${key}:corrupto:${Date.now()}`, raw);
    } catch {
      /* sin espacio para la copia: seguimos igualmente */
    }
    return null;
  }
}

/**
 * Trae lo que se haya apuntado con la versión antigua **después** de haber
 * actualizado. Puede pasar si queda abierta otra pestaña con ella.
 *
 * Solo entra lo posterior al traspaso: así un entreno que borraste en la
 * versión nueva no resucita desde la copia antigua.
 */
function mergeLegacy(store: Store, raw: string | null): Store {
  if (!raw) return store;
  const now = print(raw);
  if (store.legacy?.print === now) return store;
  const since = store.legacy?.at ?? 0;
  const legacy = { print: now, at: Date.now() };
  const parsed = parse(LEGACY_KEY);
  if (!parsed) return { ...store, legacy };

  const other = migrate(parsed);
  const known = new Set(store.sessions.map((s) => s.id));
  const extra = other.sessions.filter((s) => !known.has(s.id) && s.id !== store.active?.id && (s.end ?? s.start) > since);
  const active = store.active ?? (other.active && other.active.start > since && !known.has(other.active.id) ? other.active : null);
  return {
    ...store,
    legacy,
    active,
    sessions: extra.length ? [...extra, ...store.sessions].sort((a, b) => b.start - a.start) : store.sessions,
  };
}

/** Copia que hay que guardar aparte en cuanto arranque la app. */
let pendingSnapshot: { reason: SnapshotReason; json: string; sessions: number } | null = null;

/** Lo que hay guardado, y si coincide con lo que ya está en el disco. */
function read(): { store: Store; saved: boolean; upgraded?: boolean } {
  if (typeof localStorage === 'undefined') return { store: emptyStore(), saved: false };
  let legacyRaw: string | null;
  try {
    legacyRaw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return { store: emptyStore(), saved: false };
  }
  const current = parse(KEY);

  if (current) {
    const store = migrate(current);
    const active = parse(ACTIVE_KEY) as unknown as Session | null;
    if (active?.id && Array.isArray(active.exercises)) store.active = cleanSession(active);
    /* Si se cerró entre guardar el entreno y vaciar el que estaba en curso. */
    if (store.active && store.sessions.some((s) => s.id === store.active?.id)) store.active = null;
    const merged = mergeLegacy(store, legacyRaw);
    const upgraded = (current.version ?? 1) < VERSION;
    return { store: merged, saved: merged === store && !upgraded, upgraded };
  }

  const legacy = legacyRaw ? parse(LEGACY_KEY) : null;
  if (!legacy || !legacyRaw) return { store: emptyStore(), saved: false };

  const store: Store = { ...migrate(legacy), legacy: { print: print(legacyRaw), at: Date.now() } };
  pendingSnapshot = { reason: 'actualizar', json: legacyRaw, sessions: store.sessions.length };
  return { store, saved: false };
}

/* ── Escribir ────────────────────────────────────────────────────────────── */

const loaded = read();
let state: Store = loaded.store;
const listeners = new Set<() => void>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;

/** Lo último que llegó al disco, para no volver a escribir lo que no cambió. */
let written: Store | null = loaded.saved ? state : null;
let failed = false;

/** ¿Falló la última escritura? La app tiene que decirlo, no callárselo. */
export function saveFailed(): boolean {
  return failed;
}

function flush() {
  writeTimer = null;
  /* Nada de lo que pase dentro del ejemplo llega al disco. */
  if (demo) return;
  if (typeof localStorage === 'undefined') return;
  const before = failed;
  try {
    const { active, ...rest } = state;
    const { active: _a, ...prev } = written ?? ({} as Store);
    const changed = !written || (Object.keys({ ...rest, ...prev }) as (keyof typeof rest)[]).some((k) => rest[k] !== prev[k]);
    if (changed) localStorage.setItem(KEY, JSON.stringify(rest));
    if (!written || active !== written.active) {
      if (active) localStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
      else localStorage.removeItem(ACTIVE_KEY);
    }
    written = state;
    failed = false;
  } catch {
    /* Cuota llena o modo privado. El entreno sigue en memoria y se avisa. */
    failed = true;
  }
  if (failed !== before) notify();
}

/** Escribe agrupando ráfagas: teclear un peso no debe serializar 8 veces. */
function persist() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(flush, 120);
}

/* ── Modo demo ───────────────────────────────────────────────────────────── */

/**
 * Almacén de ejemplo, cuando está puesto.
 *
 * Vive solo en memoria y nunca se escribe: el modo demo no puede tocar los
 * datos reales, ni siquiera si dentro del ejemplo se apunta un entreno. Los
 * datos de verdad se quedan intactos en su sitio, y al recargar la página el
 * ejemplo desaparece solo.
 */
let demo: Store | null = null;

export function isDemo(): boolean {
  return demo != null;
}

/* Lo recién traído de la versión anterior se escribe ya, sin esperar a que
   cambie nada: así el traspaso queda hecho una sola vez. */
if (pendingSnapshot || loaded.upgraded) flush();

export function getStore(): Store {
  return demo ?? state;
}

function notify() {
  for (const l of listeners) l();
}

/**
 * Entra en el modo demo. Construye el ejemplo al vuelo —no ocupa sitio
 * guardado— y deja los datos reales donde estaban.
 */
export function enterDemo(build: () => Store): void {
  if (writeTimer) flush();
  demo = build();
  notify();
}

export function exitDemo(): void {
  if (!demo) return;
  demo = null;
  notify();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function update(fn: (s: Store) => Store): void {
  if (demo) {
    /* Dentro del ejemplo se puede trastear —empezar un entreno, apuntar
       series— y nada de eso sale de la memoria. */
    demo = fn(demo);
    notify();
    return;
  }
  const next = fn(state);
  if (next === state) return;
  state = next;
  persist();
  notify();
}

/** Fuerza el guardado inmediato. Se llama al cerrar u ocultar la pestaña. */
export function flushNow(): void {
  if (writeTimer) clearTimeout(writeTimer);
  flush();
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow();
  });
  /* Otra pestaña de la misma app tocando los datos. Raro, pero si pasa, la
     alternativa es escribir encima de lo que hizo la otra. */
  window.addEventListener('storage', (e) => {
    if ((e.key !== KEY && e.key !== ACTIVE_KEY) || (e.key === KEY && !e.newValue)) return;
    const fresh = read();
    state = fresh.store;
    written = fresh.saved ? state : null;
    if (!demo) notify();
  });
}

/* ── Copias ──────────────────────────────────────────────────────────────── */

/** Guarda una copia automática de lo que hay ahora mismo. */
export function snapshotNow(reason: SnapshotReason): Promise<boolean> {
  if (demo || (!state.sessions.length && !state.active)) return Promise.resolve(false);
  return saveSnapshot(reason, JSON.stringify(state), state.sessions.length);
}

/** Lo que haya quedado pendiente de copiar al arrancar. */
export function settleSnapshots(): void {
  const p = pendingSnapshot;
  pendingSnapshot = null;
  if (p) void saveSnapshot(p.reason, p.json, p.sessions);
}

export function exportJson(): string {
  return JSON.stringify(getStore(), null, 2);
}

export function importJson(
  raw: string,
  reason: SnapshotReason = 'importar',
): { ok: true; sessions: number } | { ok: false; error: string } {
  if (demo) return { ok: false, error: 'Sal del modo demo antes de importar una copia.' };
  let parsed: Stored;
  try {
    parsed = JSON.parse(raw) as Stored;
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sessions) || !(parsed.routine || parsed.routines)) {
    return { ok: false, error: 'El archivo no parece una copia de Gym Tracking.' };
  }
  let next: Store;
  try {
    next = migrate(parsed);
  } catch {
    return { ok: false, error: 'La copia está incompleta y no se ha podido leer. Tus datos siguen como estaban.' };
  }
  void snapshotNow(reason);
  /* La huella de los datos antiguos es de este móvil, no de la copia. */
  update((s) => ({ ...next, legacy: s.legacy }));
  return { ok: true, sessions: next.sessions.length };
}

export function resetAll(): void {
  /* Borrar mientras se mira el ejemplo borraría los datos de verdad sin que
     se estén viendo, que es la peor forma posible de perder un histórico. */
  if (demo) return;
  void snapshotNow('borrar');
  update((s) => ({ ...emptyStore(), legacy: s.legacy }));
  flushNow();
}

/** Devuelve la rutina en uso a como venía de fábrica. */
export function resetRoutine(): void {
  update((s) => {
    const current = activeRoutine(s);
    const fresh = current.id === MAIN_ROUTINE ? defaultRoutine() : current.id === VILLAGE_ROUTINE ? villageRoutine() : null;
    if (!fresh) return s;
    return { ...s, routines: s.routines.map((r) => (r.id === current.id ? withDays(fresh, fresh.days) : r)) };
  });
}

/* ── Almacenamiento duradero ─────────────────────────────────────────────── */

/**
 * Pide al navegador que no borre estos datos para hacer sitio.
 *
 * Sin esto, el almacenamiento de un sitio web es «best effort»: si el móvil
 * anda justo de espacio, puede desaparecer un año de entrenos sin avisar. Con
 * la app instalada en la pantalla de inicio, los navegadores suelen conceder
 * el permiso sin preguntar nada.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function storageInfo(): Promise<{ persisted: boolean; usedKB: number | null }> {
  let persisted = false;
  try {
    persisted = (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    /* el navegador no expone el dato */
  }
  /* Lo que ocupan tus datos, no la app: el navegador da el total, con los
     modelos y las imágenes dentro, y esa cifra asusta sin decir nada. */
  let usedKB: number | null = null;
  try {
    const chars = [KEY, ACTIVE_KEY].reduce((n, k) => n + (localStorage.getItem(k)?.length ?? 0), 0);
    usedKB = Math.round(chars / 1024);
  } catch {
    usedKB = null;
  }
  return { persisted, usedKB };
}

/** Cuántas sesiones se han guardado desde la última copia descargada. */
export function sessionsSinceBackup(s: Store = getStore()): number {
  if (demo) return 0;
  return Math.max(0, s.sessions.length - s.settings.lastBackupCount);
}

export function markBackedUp(): void {
  if (demo) return;
  update((s) => ({ ...s, settings: { ...s.settings, lastBackupCount: s.sessions.length } }));
  flushNow();
}
