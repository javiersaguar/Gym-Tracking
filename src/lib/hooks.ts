import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getStore, saveFailed, subscribe } from './storage';
import { onSecond } from './ticker';
import { getTimer, subscribeTimer, type TimerSnapshot } from './timer';
import type { Store } from './types';

export function useStore(): Store {
  return useSyncExternalStore(subscribe, getStore, getStore);
}

/**
 * Solo una parte del almacén. Quien lee el histórico no se repinta por cada
 * serie que se marca: la comparación es por identidad, y lo que no cambia
 * sigue siendo el mismo objeto.
 */
export function useSlice<T>(pick: (s: Store) => T): T {
  const read = () => pick(getStore());
  return useSyncExternalStore(subscribe, read, read);
}

export function useSaveFailed(): boolean {
  return useSyncExternalStore(subscribe, saveFailed, () => false);
}

/** El cronómetro de descanso. Cambia al arrancar y al parar, no cada segundo:
 *  los segundos los pinta `Clock` por su cuenta. */
export function useTimer(): TimerSnapshot {
  return useSyncExternalStore(subscribeTimer, getTimer, getTimer);
}

/** La hora, a saltos de `every` segundos. Para lo que cambia despacio. */
export function useNow(every = 60): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let last = Math.floor(Date.now() / 1000 / every);
    return onSecond((t) => {
      const step = Math.floor(t / 1000 / every);
      if (step === last) return;
      last = step;
      setNow(t);
    });
  }, [every]);
  return now;
}

/* ── Rutas ───────────────────────────────────────────────────────────────── */

const isSession = (path: string) => path.startsWith('/sesion/');

function currentPath(): string {
  const h = window.location.hash.replace(/^#/, '');
  return h || '/';
}

/**
 * La pantalla abierta. Va en la dirección, y así funciona el gesto de atrás.
 *
 * Si a la nueva le falta algo por llegar (`arrive`), se queda la de ahora
 * mientras tanto. Si no, cambia en el mismo toque que haya empezado o cerrado
 * el entreno, sin que la de antes llegue a repintarse con el cambio.
 */
export function useRoute(arrive: (path: string) => Promise<unknown> | null): [string, (to: string, replace?: boolean) => void] {
  const [path, setPath] = useState(currentPath);
  const shown = useRef({ path, top: 0 });
  /** La lista desde la que se abrió la sesión que se está viendo. */
  const list = useRef<{ path: string; top: number } | null>(null);

  const open = useCallback(() => {
    shown.current.top = window.scrollY;
    /* Se lee al llegar: si entretanto se ha pulsado otra cosa, manda lo último. */
    const next = currentPath();
    const show = () => {
      if (currentPath() === next) setPath(next);
    };
    const wait = arrive(next);
    if (wait) wait.then(show, show);
    else show();
  }, [arrive]);

  useEffect(() => {
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [open]);

  /* Una pantalla se abre por arriba. Menos al volver de ver una sesión: la
     lista sigue por donde iba. */
  useLayoutEffect(() => {
    const was = shown.current;
    if (was.path === path) return;
    const back = isSession(was.path) && list.current?.path === path ? list.current.top : 0;
    if (!isSession(was.path)) list.current = isSession(path) ? was : null;
    shown.current = { path, top: 0 };
    window.scrollTo({ top: back, behavior: 'instant' });
  }, [path]);

  const navigate = useCallback((to: string, replace = false) => {
    const next = `#${to}`;
    if (window.location.hash === next) return;
    if (replace) window.history.replaceState(null, '', next);
    else window.location.hash = to;
    // La navegación propia se resuelve en el mismo gesto. Atrás y adelante
    // siguen llegando por hashchange.
    open();
  }, [open]);

  return [path, navigate];
}

/* ── Pantalla encendida ──────────────────────────────────────────────────── */

type WakeLock = { release: () => Promise<void> };

/** Diez minutos sin tocar nada no es un descanso, es el móvil olvidado en el
 *  banco. Se deja que se apague solo; al primer toque vuelve a quedarse. */
const IDLE_MS = 10 * 60_000;

/**
 * Mantiene la pantalla encendida mientras hay un entreno abierto. El bloqueo
 * se pierde al minimizar, así que hay que volver a pedirlo al recuperar el
 * foco; sin eso se apaga a mitad de la serie.
 */
export function useKeepAwake(enabled: boolean): void {
  const lock = useRef<WakeLock | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLock> } };
    if (!nav.wakeLock) return;

    let cancelled = false;
    let idle: ReturnType<typeof setTimeout>;

    const release = () => {
      void lock.current?.release();
      lock.current = null;
    };
    const acquire = async () => {
      if (lock.current || document.visibilityState !== 'visible') return;
      try {
        const l = await nav.wakeLock!.request('screen');
        if (cancelled) void l.release();
        else lock.current = l;
      } catch {
        /* el navegador lo deniega (batería baja, pestaña oculta): no pasa nada */
      }
    };
    const active = () => {
      clearTimeout(idle);
      idle = setTimeout(release, IDLE_MS);
      void acquire();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') active();
      else lock.current = null;
    };

    active();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pointerdown', active, { passive: true });

    return () => {
      cancelled = true;
      clearTimeout(idle);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', active);
      release();
    };
  }, [enabled]);
}

/** Vibración corta de confirmación. Silencioso donde no exista. */
export function haptic(pattern: number | number[] = 12): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sin motor de vibración */
  }
}
