import type { ThemeName } from './theme';

/* ────────────────────────────────────────────────────────────────────────────
 * Escala de color del mapa muscular
 *
 * Azul lo menos entrenado, rojo lo más, como se lee en cualquier mapa de calor.
 * Entre los dos va del azul al rojo sin pasar por el arcoíris: los tonos
 * intermedios de un arcoíris no tienen un orden evidente, y un verde o un
 * amarillo no dicen si van antes o después.
 *
 * Además del tono cambia la luz, siempre en el mismo sentido, así que la
 * escala se entiende también en gris o si no se distinguen bien los colores.
 * En claro, más es más oscuro; en oscuro, más es más brillante. Cada paso está
 * al menos a 0,06 de luminosidad (OKLab) del siguiente.
 * ──────────────────────────────────────────────────────────────────────── */

export const HEAT: Record<ThemeName, readonly string[]> = {
  claro: ['#6DA1E1', '#7F88B1', '#9E656D', '#A43F3A', '#991711'],
  oscuro: ['#1E5599', '#5B668A', '#9F6971', '#D16C5D', '#F67654'],
};

/**
 * Gris de un músculo sin trabajo en el periodo. Lo usan la leyenda y la figura,
 * y tiene que ser el mismo: si no, la leyenda deja de explicar lo que se ve.
 */
export const UNTRAINED: Record<ThemeName, string> = { claro: '#BDB9B1', oscuro: '#6E6C69' };

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Color de la escala para un valor de 0 a 1. */
export function heat(t: number, theme: ThemeName): string {
  const stops = HEAT[theme];
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const a = channels(stops[i] as string);
  const b = channels(stops[i + 1] as string);
  return `#${a
    .map((v, k) =>
      Math.round(v + ((b[k] as number) - v) * (x - i))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
