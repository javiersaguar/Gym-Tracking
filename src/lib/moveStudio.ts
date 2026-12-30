import { chase, glide, settle } from './bodyCamera';
import { loadMoveFigure, type MoveFigure } from './moveFigure';
import { createMoveRenderer, type MoveLook, type MoveRenderer, type View } from './moveRenderer';
import { framing, lookOf } from './moveStage';
import { MOVES, type Move } from './moves';
import { createRig, type Rig } from './rig';
import type { ThemeName } from './theme';

/* ────────────────────────────────────────────────────────────────────────────
 * El estudio de las miniaturas
 *
 * Hay un solo lienzo 3D para toda la app, porque un navegador deja tener muy
 * pocos a la vez. Las miniaturas quietas se dibujan una vez, se guardan como
 * imagen y ya no cuestan nada. La que se mueve toma prestado el lienzo, hace
 * sus repeticiones y lo suelta donde lo cogió: en la misma postura que la
 * imagen de debajo, así que no se nota el cambio.
 *
 * Las imágenes se guardan también en el móvil. Al abrir la app salen de ahí, y
 * si no hay nada que mover el 3D ni se enciende.
 * ──────────────────────────────────────────────────────────────────────── */

/** Qué se dibuja: el ejercicio, con qué tema y a qué tamaño en píxeles reales. */
export type Shot = { id: string; theme: ThemeName; width: number; height: number };

export type Performance = {
  /** Otra tanda de repeticiones, desde donde esté. */
  again: (reps: number) => void;
  /** El dedo la coge: si venía girando sola, se para ahí. */
  hold: () => void;
  /** Gira la figura lo que haya corrido el dedo, en grados. */
  turn: (degrees: number) => void;
  /** La suelta con la velocidad que llevaba, en grados por segundo. */
  release: (speed: number) => void;
  stop: () => void;
};

type Studio = {
  canvas: HTMLCanvasElement;
  renderer: MoveRenderer;
  figure: MoveFigure;
  rig: Rig;
  views: Map<string, View>;
  looks: Map<string, MoveLook>;
};

/* ── Encendido ────────────────────────────────────────────────────────────── */

let studio: Promise<Studio> | null = null;

async function open(): Promise<Studio> {
  const figure = await loadMoveFigure();
  const canvas = document.createElement('canvas');
  // Con el fondo de la ficha, que tapa la imagen quieta de debajo.
  canvas.className = 'absolute inset-0 h-full w-full bg-sunken object-contain';
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    stencil: true,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('Sin WebGL2');
  canvas.addEventListener('webglcontextlost', () => {
    // El sistema se queda con la tarjeta: la próxima vez se monta otro.
    studio = null;
    stage?.stop();
  });
  const renderer = await createMoveRenderer(gl, figure);
  return { canvas, renderer, figure, rig: createRig(figure.skeleton), views: new Map(), looks: new Map() };
}

function enter(): Promise<Studio> {
  studio ??= open().catch((e: unknown) => {
    studio = null;
    throw e;
  });
  return studio;
}

const moveOf = (id: string): Move => {
  const move = MOVES[id];
  if (!move) throw new Error(`No hay dibujo para «${id}»`);
  return move;
};

function viewOf(s: Studio, shot: Shot): View {
  const aspect = shot.width / shot.height;
  const key = `${shot.id} ${aspect.toFixed(3)}`;
  const known = s.views.get(key) ?? framing(moveOf(shot.id), s.rig, aspect);
  s.views.set(key, known);
  return known;
}

function lookFor(s: Studio, { id, theme }: Shot): MoveLook {
  const key = `${id} ${theme}`;
  const known = s.looks.get(key) ?? lookOf(id, s.figure, theme);
  s.looks.set(key, known);
  return known;
}

function draw(s: Studio, shot: Shot, t: number, view = viewOf(s, shot)): void {
  if (s.canvas.width !== shot.width || s.canvas.height !== shot.height) s.renderer.resize(shot.width, shot.height);
  const move = moveOf(shot.id);
  const posed = s.rig.solve(move.pose(t));
  s.renderer.draw(posed.bones, move.gear(t, posed), view, lookFor(s, shot));
}

/* ── Quietas ──────────────────────────────────────────────────────────────── */

/* El nombre de este archivo lleva una huella de lo que hay dentro: si cambia
   un dibujo, cambia el nombre, y lo guardado con el anterior se tira. */
const EDITION = import.meta.url.split('/').pop() ?? '';
const SHELF = 'miniaturas-de-ejercicios';

let shelf: Promise<Cache | null> | null = null;
function openShelf(): Promise<Cache | null> {
  shelf ??= (async () => {
    if (import.meta.env.DEV || typeof caches === 'undefined') return null;
    try {
      const cache = await caches.open(SHELF);
      for (const old of await cache.keys()) if (!old.url.includes(EDITION)) void cache.delete(old);
      return cache;
    } catch {
      return null;
    }
  })();
  return shelf;
}

const idle = (): Promise<void> =>
  new Promise((ok) =>
    typeof requestIdleCallback === 'undefined' ? setTimeout(ok, 30) : requestIdleCallback(() => ok(), { timeout: 400 }),
  );

/** De una en una y en los ratos libres: que dibujar no estorbe a quien está tocando. */
let line: Promise<unknown> = Promise.resolve();

/** La postura que mejor explica el ejercicio, como imagen. */
export async function still(shot: Shot): Promise<Blob> {
  const cache = await openShelf();
  const key = `/${SHELF}/${EDITION}/${shot.id}-${shot.theme}-${shot.width}x${shot.height}`;
  const kept = await cache?.match(key);
  if (kept) return kept.blob();

  const made = line.then(async () => {
    const s = await enter();
    await idle();
    draw(s, shot, moveOf(shot.id).still);
    const shown = new Promise<Blob | null>((ok) => s.canvas.toBlob(ok, 'image/webp', 0.92));
    // Si alguien estaba usando el lienzo, se le deja como estaba.
    stage?.redraw();
    const blob = await shown;
    if (!blob) throw new Error('La imagen ha salido vacía');
    return blob;
  });
  line = made.catch(() => {});
  const blob = await made;
  cache?.put(key, new Response(blob)).catch(() => {});
  return blob;
}

/* ── En movimiento ────────────────────────────────────────────────────────── */

/* Una repetición, en segundos: se sube con decisión, se aguanta un momento y
   se baja despacio, que es como hay que hacerla. */
const UP = 1;
const TOP = 0.25;
const DOWN = 1.5;
const REST = 0.35;
const REP = UP + TOP + DOWN + REST;

/** Arranca y frena sin tirones. */
const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

/** De 0, estirado, a 1, encogido. */
function phase(seconds: number): number {
  const s = seconds % REP;
  if (s < UP) return smooth(s / UP);
  if (s < UP + TOP) return 1;
  if (s < UP + TOP + DOWN) return 1 - smooth((s - UP - TOP) / DOWN);
  return 0;
}

/** El momento de la subida en el que se pasa por una postura. */
function momentOf(t: number): number {
  let [lo, hi] = [0, UP];
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (phase(mid) < t) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Lo que tarda en coger y en soltar el ritmo. */
const EASE = 0.35;
/** Ahorra trabajo en pantallas rápidas manteniendo el ritmo a 60 Hz. */
const FRAME = 1000 / 65;

let stage: { stop: () => void; redraw: () => void } | null = null;

/**
 * Pone la figura en marcha dentro de `host`. Solo se mueve una cada vez: si
 * otra pide el lienzo, esta se para. `onRest` avisa de que ha acabado la tanda;
 * `onStop`, de que ya no tiene el lienzo. Con cero repeticiones empieza cogida,
 * lista para girarla.
 */
export async function perform(
  host: HTMLElement,
  shot: Shot,
  { reps, delay = 0, onRest, onStop }: { reps: number; delay?: number; onRest?: () => void; onStop?: () => void },
): Promise<Performance> {
  const s = await enter();
  stage?.stop();

  const move = moveOf(shot.id);
  const first = momentOf(move.still);
  const spin = chase(0);
  let turned = 0;
  let view = viewOf(s, shot);
  /** Segundos de ejercicio hechos y por hacer. */
  let done = 0;
  let total = reps * REP;
  let wait = delay;
  let rate = 0;
  let raf = 0;
  let last = 0;
  let held = reps === 0;
  let alive = true;

  const redraw = () => {
    if (spin.x !== turned) {
      turned = spin.x;
      view = framing(move, s.rig, shot.width / shot.height, turned);
    }
    draw(s, shot, done > 0 && done < total ? phase(first + done) : move.still, view);
  };

  const tick = (now: number) => {
    raf = 0;
    if (!alive) return;
    if (last && now - last < FRAME) {
      raf = requestAnimationFrame(tick);
      return;
    }
    // Al volver de otra app no se recupera el tiempo perdido: se sigue.
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    wait -= dt * 1000;
    if (wait <= 0 && done < total) {
      rate = Math.min(1, rate + dt / EASE, Math.max(0.06, (total - done) / EASE));
      done += dt * rate;
      if (done >= total) {
        rate = 0;
        onRest?.();
      }
    }
    const turning = settle(spin, dt, 0.05);
    if (wait <= 0 || turning) redraw();
    if (done < total || turning) raf = requestAnimationFrame(tick);
    else {
      last = 0;
      // Girada se queda puesta; de frente, debajo está la misma imagen.
      if (turned === 0 && !held) stop();
    }
  };
  const wake = () => {
    if (alive && !raf) raf = requestAnimationFrame(tick);
  };

  function stop() {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(raf);
    if (stage === mine) {
      stage = null;
      s.canvas.remove();
    }
    onStop?.();
  }

  const mine = { stop, redraw };
  stage = mine;
  redraw();
  host.append(s.canvas);
  if (total > 0) wake();

  return {
    again(more) {
      if (done >= total) {
        done = 0;
        total = 0;
      }
      total = Math.max(total, (Math.floor(done / REP) + more) * REP);
      wait = 0;
      wake();
    },
    hold() {
      held = true;
      spin.goal = null;
      spin.v = 0;
    },
    turn(degrees) {
      spin.x += degrees;
      wake();
    },
    release(speed) {
      held = false;
      if (speed) glide(spin, speed);
      wake();
    },
    stop,
  };
}
