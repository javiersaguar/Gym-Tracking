import { useSyncExternalStore } from 'react';
import { isDemo } from './storage';
import type { Settings } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Claro y oscuro
 *
 * Los colores viven en variables de CSS (`index.css`) y aquí solo se elige qué
 * juego manda. La elección se guarda además en una clave pequeña aparte: el
 * guion de `index.html` la lee antes del primer pintado, sin tener que abrir el
 * histórico entero, y así no hay un fogonazo blanco al arrancar.
 * ──────────────────────────────────────────────────────────────────────── */

export type ThemeName = 'claro' | 'oscuro';

const KEY = 'gym-tracking:tema';
const BAR: Record<ThemeName, string> = { claro: '#FAFAF8', oscuro: '#0E0E0F' };

const system = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();
let choice: Settings['theme'] = 'auto';

function resolve(): ThemeName {
  if (choice !== 'auto') return choice;
  return system?.matches ? 'oscuro' : 'claro';
}

function paint() {
  const name = resolve();
  if (document.documentElement.dataset.theme === name) return;
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[name]);
  for (const l of listeners) l();
}

system?.addEventListener('change', paint);

export function applyTheme(next: Settings['theme']): void {
  choice = next;
  try {
    if (!isDemo()) localStorage.setItem(KEY, next);
  } catch {
    /* sin almacenamiento: se decide en cada arranque */
  }
  paint();
}

/** El tema en uso, para lo que se pinta fuera de CSS: el visor del cuerpo. */
export function useThemeName(): ThemeName {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    resolve,
    () => 'claro',
  );
}

/** Barra de estado en negro mientras la pantalla está atenuada. */
export function darkenBar(on: boolean): void {
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', on ? '#000000' : BAR[resolve()]);
}
