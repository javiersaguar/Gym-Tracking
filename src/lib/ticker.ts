/* ────────────────────────────────────────────────────────────────────────────
 * Un reloj para toda la app
 *
 * Lo que más gasta batería durante un entreno es la pantalla redibujándose.
 * Antes el segundero iba dentro de React y repintaba la sesión entera cuatro
 * veces por segundo, con una animación perpetua encima. Ahora hay un único
 * temporizador que salta con cada segundo del reloj, solo avisa a quien se
 * haya apuntado y se para del todo si la app no se ve.
 * ──────────────────────────────────────────────────────────────────────── */

const listeners = new Set<(now: number) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

function tick() {
  timer = null;
  const now = Date.now();
  for (const fn of listeners) fn(now);
  schedule();
}

function schedule() {
  if (timer || !listeners.size || !visible()) return;
  /* Alineado con el segundo: todos los relojes cambian en el mismo fotograma,
     que es un repintado y no tres. */
  timer = setTimeout(tick, 1000 - (Date.now() % 1000));
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (visible()) tick();
    else if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

/** Llama a `fn` una vez por segundo mientras la app esté a la vista. */
export function onSecond(fn: (now: number) => void): () => void {
  listeners.add(fn);
  schedule();
  return () => {
    listeners.delete(fn);
    if (!listeners.size && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}
