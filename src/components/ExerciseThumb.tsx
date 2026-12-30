import { useEffect, useLayoutEffect, useReducer, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { haptic } from '../lib/hooks';
import { prefersReduced } from '../lib/motion';
import type { Performance, Shot } from '../lib/moveStudio';
import { useThemeName } from '../lib/theme';
import { Icon } from './icons';
import { IconButton, cx } from './ui';

/* ────────────────────────────────────────────────────────────────────────────
 * El ejercicio, dibujado
 *
 * La figura haciendo el gesto, con lo que trabaja en azul. Quieta es una imagen
 * y no cuesta nada; el ejercicio que toca hace unas repeticiones y se para. En
 * bucle gastaría batería todo el entrenamiento para enseñar lo que ya se ha
 * visto, y algo que no deja de moverse estorba para apuntar.
 *
 * El 3D llega aparte y en los ratos libres: ninguna pantalla lo espera.
 * ──────────────────────────────────────────────────────────────────────── */

const studio = () => import('../lib/moveStudio');

/** Repeticiones de una tanda. */
const REPS = 3;
/** Que dé tiempo a que se asiente lo que se acaba de abrir. */
const SETTLE = 350;

/* ── Lo común ─────────────────────────────────────────────────────────────── */

/** Uno solo vigila qué miniaturas están a la vista. */
let eye: IntersectionObserver | null = null;
const watched = new WeakMap<Element, (on: boolean) => void>();

function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Con un poco de margen: que al desplazarse lleguen ya dibujadas.
    eye ??= new IntersectionObserver((all) => all.forEach((e) => watched.get(e.target)?.(e.isIntersecting)), {
      rootMargin: '160px 0px',
    });
    watched.set(el, setOn);
    eye.observe(el);
    return () => {
      eye?.unobserve(el);
      watched.delete(el);
    };
  }, [ref]);
  return on;
}

/** Las ya dibujadas en esta visita: al volver a una pantalla salen a la primera. */
const drawn = new Map<string, string>();

/**
 * La imagen quieta y la figura en marcha, dentro de `box`. Ese elemento es para
 * el lienzo y nada más: React no debe poner nada dentro.
 */
function useMove(box: RefObject<HTMLDivElement | null>, shot: Shot | null, onRest?: () => void) {
  const visible = useOnScreen(box);
  const [, arrived] = useReducer((n: number) => n + 1, 0);
  const [failed, setFailed] = useState(false);
  const live = useRef<Performance | null>(null);

  const key = shot && `${shot.id} ${shot.theme} ${shot.width}x${shot.height}`;
  const src = key ? drawn.get(key) : undefined;
  const [known] = useState(src != null);
  const pending = visible && !src;

  useEffect(() => {
    if (!pending || !shot || !key) return;
    let gone = false;
    studio()
      .then((s) => s.still(shot))
      .then((image) => {
        if (!drawn.has(key)) drawn.set(key, URL.createObjectURL(image));
        if (!gone) arrived();
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
    // `key` ya dice todo lo que hay en `shot`.
  }, [pending, key]);

  // Fuera de la vista, o si cambia lo que se dibuja, no se mueve nada.
  useEffect(() => {
    if (visible) return () => live.current?.stop();
  }, [visible, key]);

  /** Una tanda. Con cero repeticiones la figura solo queda lista para girarla. */
  const go = async (reps: number, delay = 0) => {
    const host = box.current;
    if (!host || !shot) return;
    if (live.current) {
      live.current.again(reps);
      return;
    }
    // Otra miniatura puede quitarle el lienzo antes de que llegue a usarlo.
    let over = false;
    const onStop = () => {
      over = true;
      live.current = null;
    };
    try {
      const { perform } = await studio();
      const p = await perform(host, shot, { reps, delay, onRest, onStop });
      if (!host.isConnected) p.stop();
      else if (!over) live.current = p;
    } catch {
      // Sin 3D se queda la imagen, o el dibujo de repuesto.
      onRest?.();
    }
  };

  const picture = failed ? (
    <Icon name="rutina" className="absolute inset-0 m-auto h-5 w-5 text-ink-faint" />
  ) : (
    src && (
      <img
        src={src}
        alt=""
        decoding="sync"
        draggable={false}
        className={cx('absolute inset-0 h-full w-full object-contain', !known && 'swap')}
      />
    )
  );
  return { picture, go, live, failed, ready: visible && src != null };
}

/* ── Miniatura ────────────────────────────────────────────────────────────── */

/** De sobra para la mayor de las dos en un móvil con mucha densidad. */
const SMALL = 240;

export function ExerciseThumb({
  id,
  size,
  play = null,
  label,
  className,
}: {
  id: string;
  size: 'sm' | 'md';
  /** Hace una tanda al aparecer, y otra cada vez que cambia. */
  play?: string | number | null;
  /** Nombre del ejercicio. Con él se puede tocar para verlo en marcha. */
  label?: string;
  className?: string;
}) {
  const theme = useThemeName();
  const box = useRef<HTMLDivElement>(null);
  const cue = useRef<string | number | null>(null);
  const { picture, go, ready } = useMove(box, { id, theme, width: SMALL, height: SMALL });

  useEffect(() => {
    if (play == null || !ready || cue.current === play) return;
    cue.current = play;
    if (!prefersReduced()) void go(REPS, SETTLE);
  }, [play, ready]);

  const tile = cx('relative overflow-hidden rounded-lg bg-sunken', size === 'sm' ? 'h-12 w-12' : 'h-20 w-20');
  const inside = (
    <>
      {picture}
      <div ref={box} className="absolute inset-0" />
    </>
  );
  if (!label) {
    return (
      <div aria-hidden className={cx(tile, 'shrink-0', className)}>
        {inside}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Ver cómo se hace ${label}`}
      onClick={() => {
        haptic(8);
        void go(REPS);
      }}
      className={cx('pressable block shrink-0', tile, className)}
    >
      {inside}
    </button>
  );
}

/* ── En grande ────────────────────────────────────────────────────────────── */

/** Alto, en píxeles de pantalla. */
const TALL = 236;
/** Lo que gira la figura por cada píxel que corre el dedo, en grados. */
const DRAG = 0.55;

/** La misma figura a todo el ancho, que además se puede girar con el dedo. */
export function ExerciseDemo({ id, name, className }: { id: string; name: string; className?: string }) {
  const theme = useThemeName();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [resting, setResting] = useState(false);
  const held = useRef<{ id: number; from: number; x: number; trail: { t: number; x: number }[] } | null>(null);

  useLayoutEffect(() => setWidth(box.current?.clientWidth ?? 0), []);
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const { picture, go, live, failed, ready } = useMove(
    box,
    width ? { id, theme, width: Math.round(width * density), height: TALL * density } : null,
    () => setResting(true),
  );

  const play = (delay?: number) => {
    setResting(false);
    void go(REPS, delay);
  };

  useEffect(() => {
    if (!ready) return;
    if (prefersReduced()) setResting(true);
    else play(SETTLE);
  }, [ready]);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || held.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { id: e.pointerId, from: e.clientX, x: e.clientX, trail: [] };
    if (live.current) live.current.hold();
    // Si para cuando llega el lienzo ya se ha levantado el dedo, no hacía falta.
    else void go(0).then(() => held.current ?? live.current?.release(0));
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id !== e.pointerId) return;
    live.current?.turn((e.clientX - h.x) * DRAG);
    h.x = e.clientX;
    h.trail.push({ t: e.timeStamp, x: e.clientX });
    if (h.trail.length > 12) h.trail.shift();
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id !== e.pointerId) return;
    held.current = null;
    // Si el dedo se para antes de levantarse, no hay lanzamiento.
    const recent = h.trail.filter((p) => e.timeStamp - p.t < 90);
    const [a, b] = [recent[0], recent[recent.length - 1]];
    const thrown = a && b && b.t - a.t > 12 && !prefersReduced();
    live.current?.release(thrown ? (((b.x - a.x) * DRAG) / (b.t - a.t)) * 1000 : 0);
  };

  // Sin 3D no hay nada que enseñar en grande: mejor nada que un hueco.
  if (failed) return null;
  return (
    <figure className={className}>
      <div className="relative h-[236px] overflow-hidden rounded-xl bg-sunken">
        {picture}
        <div
          ref={box}
          role="img"
          aria-label={`Cómo se hace ${name}, con lo que trabaja en azul`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className="absolute inset-0 cursor-grab touch-pan-y select-none active:cursor-grabbing"
        />
        <IconButton
          icon="repetir"
          label="Repetir el movimiento"
          onClick={() => {
            haptic(8);
            play();
          }}
          aria-hidden={!resting}
          tabIndex={resting ? 0 : -1}
          className={cx(
            'absolute bottom-1 right-1 transition-opacity duration-200',
            !resting && 'pointer-events-none opacity-0',
          )}
        />
      </div>
      <figcaption className="mt-2 text-micro text-ink-faint">En azul, lo que trabaja. Arrastra para girar la figura.</figcaption>
    </figure>
  );
}
