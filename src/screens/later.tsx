import { lazy, useState, type ComponentType } from 'react';

/* ────────────────────────────────────────────────────────────────────────────
 * Pantallas que no van en el arranque
 *
 * La portada y «Hoy» son lo primero que se ve y vienen con la app. El resto
 * llega aparte, en los ratos libres de después, y así al pulsar ya está. Sin
 * conexión también: el service worker lo guarda todo.
 * ──────────────────────────────────────────────────────────────────────── */

type Later = { fetch: () => Promise<unknown>; ready: () => boolean };

/**
 * `lazy` a secas deja la pantalla en blanco la primera vez, aunque el archivo
 * ya esté en el móvil: React espera 300 ms antes de quitar un hueco que ha
 * llegado a enseñar. La que ya ha llegado se monta directamente.
 */
function later<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> & Later {
  let here: ComponentType<P> | null = null;
  const fetch = async () => (here ??= await load());
  const Coming = lazy(async () => ({ default: await fetch() })) as unknown as ComponentType<P>;

  function Screen(props: P) {
    /* Se elige al montar. Cambiar de una a otra después la reiniciaría. */
    const [Body] = useState(() => here ?? Coming);
    return <Body {...props} />;
  }
  return Object.assign(Screen, { fetch, ready: () => here != null });
}

export const Entreno = later(() => import('./Entreno').then((m) => m.Entreno));
export const Progreso = later(() => import('./Progreso').then((m) => m.Progreso));
export const Registro = later(() => import('./Registro').then((m) => m.Registro));
export const Historial = later(() => import('./Historial').then((m) => m.Historial));
export const Resumen = later(() => import('./Resumen').then((m) => m.Resumen));
export const Rutina = later(() => import('./Rutina').then((m) => m.Rutina));
export const Ajustes = later(() => import('./Ajustes').then((m) => m.Ajustes));

/** Por orden de uso. */
const BY_PATH: Record<string, Later> = {
  entreno: Entreno,
  progreso: Progreso,
  registro: Registro,
  historial: Historial,
  sesion: Resumen,
  rutina: Rutina,
  ajustes: Ajustes,
};

/** Lo que falta para poder abrir una pantalla, o null si ya está todo. */
export function arrive(path: string): Promise<unknown> | null {
  const screen = BY_PATH[path.split('/')[1] ?? ''];
  return screen && !screen.ready() ? screen.fetch() : null;
}

/** Trae las que falten, de una en una y sin estorbar. La que falle se vuelve a
 *  pedir al abrirla. */
export async function fetchAhead(): Promise<void> {
  for (const screen of Object.values(BY_PATH)) {
    await new Promise<void>((ok) =>
      typeof requestIdleCallback === 'undefined' ? setTimeout(ok, 200) : requestIdleCallback(() => ok(), { timeout: 2000 }),
    );
    await screen.fetch().catch(() => {});
  }
}
