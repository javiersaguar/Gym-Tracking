import { useEffect, useLayoutEffect, useState } from 'react';

/* ────────────────────────────────────────────────────────────────────────────
 * Movimiento
 *
 * Todo lo que se mueve en la app lo mueve el propio navegador: transiciones de
 * CSS y la API de animaciones, siempre sobre `transform` y `opacity`. Van en el
 * compositor, así que no despiertan al hilo principal en cada fotograma ni
 * gastan batería cuando nada cambia. No hay ni una animación perpetua.
 * ──────────────────────────────────────────────────────────────────────── */

export function prefersReduced(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FRAME = 1 / 60;

/**
 * Recorrido de un muelle entre dos posiciones, muestreado a fotogramas.
 *
 * Arranca con la velocidad que llevaba el dedo, que es lo que hace que no se
 * note la costura entre arrastrar y soltar. `damping` 1 no rebota; por debajo,
 * un poco, y solo tiene sentido si el gesto traía impulso.
 */
export function spring(
  from: number,
  to: number,
  { velocity = 0, damping = 1, response = 0.35 }: { velocity?: number; damping?: number; response?: number } = {},
): { values: number[]; duration: number } {
  const w = (2 * Math.PI) / response;
  const x = from - to;
  const wd = w * Math.sqrt(Math.max(0, 1 - damping * damping));
  const at = (t: number) =>
    damping >= 1
      ? to + (x + (velocity + w * x) * t) * Math.exp(-w * t)
      : to + Math.exp(-damping * w * t) * (x * Math.cos(wd * t) + ((velocity + damping * w * x) / wd) * Math.sin(wd * t));

  const values = [from];
  let still = 0;
  for (let t = FRAME; t < 1.5 && still < 3; t += FRAME) {
    const v = at(t);
    values.push(v);
    still = Math.abs(v - to) < 0.5 ? still + 1 : 0;
  }
  values.push(to);
  return { values, duration: (values.length - 1) * FRAME * 1000 };
}

/** Dónde se pararía un gesto si se dejara ir, como al soltar una lista. */
export function project(velocity: number, deceleration = 0.998): number {
  return ((velocity / 1000) * deceleration) / (1 - deceleration);
}

/** Resistencia al pasarse de un borde: cede, pero cada vez menos. */
export function rubberband(over: number, dimension: number, give = 0.55): number {
  return (over * dimension * give) / (dimension + give * Math.abs(over));
}

/**
 * Mantiene algo en pantalla mientras sale.
 *
 * `shown` se enciende un fotograma después de montar, así que el elemento
 * nace en su estado cerrado y la transición de CSS lo trae. Al ser una
 * transición y no una animación por fotogramas clave, si se abre y se cierra
 * deprisa da la vuelta desde donde esté en vez de empezar otra vez.
 */
export function usePresence(open: boolean, exitMs = 200): { mounted: boolean; shown: boolean } {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useLayoutEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (open) {
      if (!mounted) return;
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const id = setTimeout(() => setMounted(false), prefersReduced() ? 0 : exitMs);
    return () => clearTimeout(id);
  }, [open, mounted, exitMs]);

  return { mounted, shown };
}
