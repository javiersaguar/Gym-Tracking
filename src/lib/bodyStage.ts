import { castRay, type Figure, type Vec3 } from './body3d';
import {
  FAR,
  HOME,
  NEAR,
  chase,
  glide,
  nearestTurn,
  rayAt,
  screenAxes,
  screenOf,
  settle,
  within,
  type Chase,
} from './bodyCamera';
import { HALF, createRenderer, type Camera, type Light, type Paint, type RGB, type Renderer } from './bodyRenderer';
import { prefersReduced } from './motion';

/* ────────────────────────────────────────────────────────────────────────────
 * El visor en marcha
 *
 * Gestos, muelles y dibujo. Se pide un fotograma solo cuando algo cambia, y en
 * cuanto todo se asienta no corre nada: con la figura quieta en pantalla, el
 * gasto es cero. Tampoco se dibuja si se ha ido de la vista al bajar la página.
 *
 * El dedo manda siempre. Todo lo que se mueve solo son muelles que arrancan
 * desde donde está la figura y con la velocidad que llevaba, así que se puede
 * agarrar a mitad de un giro sin que pegue un salto.
 * ──────────────────────────────────────────────────────────────────────── */

/** Un sitio de la superficie, con la dirección en la que mira. */
export type Pin = { point: Vec3; normal: Vec3 };

export type Tap = { id: string; pin: Pin; x: number; y: number };

export type StageOptions = {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  figure: Figure;
  relief: () => Promise<ImageBitmap[]>;
  /** Cartel que acompaña al músculo elegido. */
  tag: () => HTMLElement | null;
  onTap: (tap: Tap | null) => void;
  /** Doble toque: volver a la vista de partida. */
  onHome: () => void;
  /** Si la vista ya no es la de partida, hace falta un botón para volver. */
  onAway: (away: boolean) => void;
  onLost: (lost: boolean) => void;
};

export type Stage = {
  paint: (next: Paint[], light: Light) => void;
  /** Gira por el camino corto, sin tocar el acercamiento. */
  turn: (yaw: number) => void;
  move: (view: Omit<Camera, 'aspect'>) => void;
  /** La vista de partida. */
  home: () => void;
  pin: (pin: Pin | null) => void;
  aspect: () => number;
  yaw: () => number;
  /** Mitad del cuerpo que se está mirando: el signo de `x`, o cero si es entera. */
  side: () => number;
  /** Entrada: llega girando un poco, que es como se cuenta que se puede girar. */
  arrive: () => void;
  dispose: () => void;
};

/** Lo que tarda el mapa en cambiar de color. */
const FADE = 320;
/** Resolución: por encima de 2 el ojo no lo nota y la batería sí. */
const SHARP = 2;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const copy = (p: Paint): Paint => ({ ...p, color: [...p.color] as RGB });

export async function createStage(o: StageOptions): Promise<Stage> {
  const { host, canvas, figure } = o;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('Sin WebGL2');
  let renderer: Renderer | null = createRenderer(gl, figure, await o.relief());

  const calm = prefersReduced();
  const yaw = chase(HOME.yaw);
  const zoom = chase(Math.log(HOME.distance));
  const target = HOME.target.map((x) => chase(x)) as [Chase, Chase, Chase];

  let now: Paint[] = [];
  let before: Paint[] = [];
  let after: Paint[] = [];
  let light: Light | null = null;
  let fadeFrom = 0;
  let fading = false;

  let pin: Pin | null = null;
  let away = false;
  let alive = true;
  let seen = true;
  let raf = 0;
  let last = 0;
  let width = 1;
  let height = 1;
  /** Se afloja la nitidez si el móvil no llega mientras se mueve. */
  let detail = 1;
  let slow = 0;
  let drawnAt = 0;

  const view = (): Camera => ({
    yaw: yaw.x,
    target: [target[0].x, target[1].x, target[2].x],
    distance: Math.exp(zoom.x),
    aspect: width / height,
  });

  const wake = () => {
    if (alive && seen && !raf && renderer && light) raf = requestAnimationFrame(tick);
  };

  const fit = (scale: number) => {
    const density = Math.min(window.devicePixelRatio || 1, SHARP) * scale;
    drawnAt = scale;
    renderer?.resize(Math.max(1, Math.round(width * density)), Math.max(1, Math.round(height * density)));
  };

  function tick(time: number) {
    raf = 0;
    if (!renderer || !light) return;
    const step = last ? time - last : 16;
    const dt = Math.min(0.05, step / 1000);
    last = time;

    const held = fingers.size > 0;
    let busy = settle(yaw, dt, 0.0006);
    busy = settle(zoom, dt, 0.0004) || busy;
    for (const t of target) busy = settle(t, dt, 0.15) || busy;

    if (fading) {
      const t = Math.min(1, (time - fadeFrom) / FADE);
      const k = 1 - (1 - t) ** 3;
      now.forEach((p, i) => {
        const a = before[i] as Paint;
        const b = after[i] as Paint;
        for (let c = 0; c < 3; c++) p.color[c] = mix(a.color[c] as number, b.color[c] as number, k);
        p.glow = mix(a.glow, b.glow, k);
        p.solid = mix(a.solid, b.solid, k);
        p.sink = mix(a.sink, b.sink, k);
        p.bare = mix(a.bare, b.bare, k);
      });
      fading = t < 1;
      busy = busy || fading;
    }

    // Diez fotogramas seguidos sin llegar a cuarenta por segundo: menos puntos.
    if (busy || held) slow = step > 25 && step < 200 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 10 && detail > 0.6) {
      detail *= 0.8;
      slow = 0;
    }
    const scale = busy || held ? detail : 1;
    if (scale !== drawnAt) fit(scale);

    renderer.draw(view(), now, light);
    place();

    if (busy) wake();
    else if (!held) last = 0;
  }

  /* ── Cartel ─────────────────────────────────────────────────────────────── */

  const place = () => {
    const node = o.tag();
    if (!node) return;
    if (!pin) {
      node.style.opacity = '0';
      node.style.visibility = 'hidden';
      return;
    }
    const camera = view();
    const at = screenOf(camera, pin.point);
    const { toward } = screenAxes(camera.yaw);
    // Cuando el músculo se da la vuelta, el cartel estaría señalando a otro.
    const facing = pin.normal[0] * toward[0] + pin.normal[1] * toward[1] + Math.abs(pin.normal[2]) * 0.5;
    const visible = facing > 0.06 && Math.abs(at.x) < 1.05 && Math.abs(at.y) < 1.02;
    node.style.opacity = visible ? '1' : '0';
    node.style.visibility = visible ? 'visible' : 'hidden';

    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const x = ((at.x + 1) / 2) * width;
    const y = ((1 - at.y) / 2) * height;
    // Encima del músculo; debajo, si arriba no cabe. Nunca cortado por un lado.
    const top = y < h + 18 ? Math.min(y + 14, height - h - 4) : y - h - 14;
    const left = Math.min(width - w - 4, Math.max(4, x - w / 2));
    node.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  };

  /* ── Movimiento ─────────────────────────────────────────────────────────── */

  const go = (s: Chase, goal: number, response: number) => {
    if (calm) {
      s.x = goal;
      s.v = 0;
      s.goal = null;
      return;
    }
    s.goal = goal;
    s.response = response;
  };

  const stop = () => {
    for (const s of [yaw, zoom, ...target]) {
      s.v = 0;
      s.goal = null;
    }
  };

  const report = () => {
    const d = Math.exp(zoom.goal ?? zoom.x);
    const next = d < FAR * 0.96;
    canvas.style.touchAction = next ? 'none' : 'pan-y';
    if (next !== away) {
      away = next;
      o.onAway(away);
    }
  };

  const move = (v: Omit<Camera, 'aspect'>) => {
    go(yaw, nearestTurn(yaw.x, v.yaw), 0.6);
    go(zoom, Math.log(v.distance), 0.55);
    v.target.forEach((x, k) => go(target[k] as Chase, x, 0.55));
    report();
    wake();
  };

  const home = () => move({ yaw: HOME.yaw, distance: HOME.distance, target: [...HOME.target] as Vec3 });

  /* ── Dedos ──────────────────────────────────────────────────────────────── */

  const fingers = new Map<number, { x: number; y: number }>();
  let trail: { t: number; yaw: number; z: number }[] = [];
  let travel = 0;
  let downAt = 0;
  let lastTap = 0;
  let pinch: { spread: number; zoom: number; x: number; y: number } | null = null;

  const inside = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((x - r.left) / r.width) * 2 - 1, y: 1 - ((y - r.top) / r.height) * 2 };
  };
  const pair = () => {
    const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { spread: Math.hypot(a.x - b.x, a.y - b.y) || 1, ...inside((a.x + b.x) / 2, (a.y + b.y) / 2) };
  };

  /** Acerca o aleja dejando quieto lo que hay debajo del dedo. */
  const zoomAt = (next: number, from: { x: number; y: number }, to: { x: number; y: number }) => {
    const { right } = screenAxes(yaw.x);
    const aspect = width / height;
    const d0 = Math.exp(zoom.x) * HALF;
    const d1 = Math.exp(next) * HALF;
    const u = (from.x * d0 - to.x * d1) * aspect;
    target[0].x += right[0] * u;
    target[1].x += right[1] * u;
    target[2].x += from.y * d0 - to.y * d1;
    zoom.x = next;
  };

  /** Pasados los topes sigue cediendo, pero cada vez menos. */
  const soften = (z: number) => {
    const lo = Math.log(NEAR);
    const hi = Math.log(FAR);
    if (z > hi) return hi + (1 - Math.exp(-(z - hi) * 2)) * 0.12;
    if (z < lo) return lo - (1 - Math.exp(-(lo - z) * 2)) * 0.12;
    return z;
  };

  /** Al soltar, todo vuelve a donde se puede estar. */
  const rest = () => {
    const z = Math.min(Math.log(FAR), Math.max(Math.log(NEAR), zoom.goal ?? zoom.x));
    if (z !== zoom.x) go(zoom, z, 0.35);
    const free = target.map((t) => t.goal ?? t.x) as Vec3;
    const kept = within(free, Math.exp(z), width / height);
    kept.forEach((x, k) => {
      const t = target[k] as Chase;
      if (Math.abs(x - (t.goal ?? t.x)) > 0.01) go(t, x, 0.4);
    });
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* el dedo ya se había levantado: el gesto sigue sin captura */
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stop();
    if (fingers.size === 1) {
      travel = 0;
      downAt = e.timeStamp;
      trail = [];
    } else {
      const p = pair();
      pinch = { spread: p.spread, zoom: zoom.x, x: p.x, y: p.y };
      travel = 99;
    }
  };

  const onMove = (e: PointerEvent) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x;
    const dy = e.clientY - was.y;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    travel += Math.abs(dx) + Math.abs(dy);

    if (pinch && fingers.size === 2) {
      const p = pair();
      zoomAt(soften(pinch.zoom + Math.log(pinch.spread / p.spread)), pinch, p);
      pinch.x = p.x;
      pinch.y = p.y;
      report();
    } else if (fingers.size === 1) {
      /* De cerca la superficie va pegada al dedo. De lejos daría una vuelta
         entera en un palmo, así que ahí se frena un poco. */
      const mm = (Math.exp(zoom.x) * HALF * 2) / height;
      yaw.x += dx * Math.min(0.0135, mm / 130);
      if (away) {
        target[2].x += dy * mm;
        const kept = within([target[0].x, target[1].x, target[2].x], Math.exp(zoom.x), width / height);
        // En el borde cede a medias, y al soltar vuelve.
        if (kept[2] !== target[2].x) target[2].x = mix(target[2].x, kept[2], 0.5);
      }
      trail.push({ t: e.timeStamp, yaw: yaw.x, z: target[2].x });
      if (trail.length > 12) trail.shift();
    }
    wake();
  };

  const onUp = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) {
      // Levantar un dedo del pellizco no es empezar a girar con el otro.
      pinch = null;
      trail = [];
      rest();
      report();
      wake();
      return;
    }
    if (e.type === 'pointerup' && travel < 10 && e.timeStamp - downAt < 500) {
      if (e.timeStamp - lastTap < 320) {
        lastTap = 0;
        o.onHome();
      } else {
        lastTap = e.timeStamp;
        tap(e.clientX, e.clientY);
      }
    } else if (!calm) {
      // Si el dedo se para antes de levantarse, no hay lanzamiento.
      const recent = trail.filter((s) => e.timeStamp - s.t < 90);
      const a = recent[0];
      const b = recent[recent.length - 1];
      if (a && b && b.t - a.t > 12) {
        const s = (b.t - a.t) / 1000;
        glide(yaw, (b.yaw - a.yaw) / s);
        if (away) glide(target[2], (b.z - a.z) / s);
      }
    }
    rest();
    wake();
  };

  /** Lo que hay debajo del dedo, con unos píxeles de margen. */
  const tap = (clientX: number, clientY: number) => {
    const camera = view();
    const solid = (mat: number) => (now[mat]?.solid ?? 1) > 0.5 && (now[mat]?.sink ?? 0) < 1;
    for (const [dx, dy] of AROUND) {
      const p = inside(clientX + dx, clientY + dy);
      const ray = rayAt(camera, p.x, p.y);
      const hit = castRay(figure, ray.from, ray.dir, solid);
      const id = hit ? figure.mats[hit.mat] : undefined;
      if (!hit || !id) continue;
      const box = canvas.getBoundingClientRect();
      pin = { point: hit.point, normal: hit.normal };
      o.onTap({ id, pin, x: clientX - box.left, y: clientY - box.top });
      return;
    }
    pin = null;
    o.onTap(null);
  };

  /* Con dos dedos nunca se desplaza la página, aunque el primero haya caído
     cuando todavía se podía. */
  const onTouch = (e: TouchEvent) => {
    if (e.cancelable && (e.touches.length > 1 || away)) e.preventDefault();
  };

  // El pellizco del panel táctil de un portátil llega como rueda con Ctrl.
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    stop();
    const p = inside(e.clientX, e.clientY);
    const next = Math.min(Math.log(FAR), Math.max(Math.log(NEAR), zoom.x + e.deltaY * 0.01));
    zoomAt(next, p, p);
    rest();
    report();
    wake();
  };

  /* ── Alrededor ──────────────────────────────────────────────────────────── */

  const onLost = (e: Event) => {
    e.preventDefault();
    renderer = null;
    o.onLost(true);
  };
  const onRestored = () => {
    o.relief()
      .then((planes) => {
        if (!alive) return;
        renderer = createRenderer(gl, figure, planes);
        fit(1);
        o.onLost(false);
        wake();
      })
      .catch(() => {});
  };

  const sizes = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    drawnAt = 0;
    wake();
  });
  const sight = new IntersectionObserver(([entry]) => {
    seen = entry?.isIntersecting ?? true;
    if (seen) wake();
    else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }
  });

  width = host.clientWidth || 1;
  height = host.clientHeight || 1;
  canvas.style.touchAction = 'pan-y';
  sizes.observe(host);
  sight.observe(host);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('touchmove', onTouch, { passive: false });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  return {
    paint(next, nextLight) {
      light = nextLight;
      if (!now.length) {
        // La primera vez no viene de ningún color.
        now = next.map(copy);
        after = next;
      } else {
        before = now.map(copy);
        after = next;
        fadeFrom = performance.now();
        fading = true;
      }
      wake();
    },
    turn(next) {
      // Media vuelta justa sigue en el sentido que lleve, sin dudar.
      const goal = Math.abs(next - yaw.x) <= Math.PI + 0.01 ? next : nearestTurn(yaw.x, next);
      go(yaw, goal, 0.6);
      wake();
    },
    move,
    home,
    pin(next) {
      pin = next;
      wake();
    },
    aspect: () => width / height,
    yaw: () => yaw.goal ?? yaw.x,
    side() {
      const x = target[0].goal ?? target[0].x;
      return Math.abs(x) > 40 ? Math.sign(x) : 0;
    },
    arrive() {
      if (calm) return;
      yaw.x = 0.55;
      go(yaw, 0, 1.1);
      wake();
    },
    dispose() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      sizes.disconnect();
      sight.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('touchmove', onTouch);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
      renderer = null;
      // Los móviles dan pocos contextos a la vez: se devuelve al salir.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** El toque y su cerco: primero el punto exacto y luego a nueve píxeles. */
const AROUND: [number, number][] = [
  [0, 0],
  ...Array.from({ length: 8 }, (_, i): [number, number] => {
    const a = (i * Math.PI) / 4;
    return [Math.cos(a) * 9, Math.sin(a) * 9];
  }),
];
