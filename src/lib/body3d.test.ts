import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AXIS, COVERED_BY, NO_AXIS, STRIDE, boxOf, castRay, decodeFigure, facing, muscleOf, type Vec3 } from './body3d';
import { FAR, NEAR, chase, frame, glide, nearestTurn, rayAt, screenOf, settle, within } from './bodyCamera';
import { paintOf } from './bodyPaint';
import type { Camera } from './bodyRenderer';
import { HEAD_BY_ID } from './heads';
import { HEAT, UNTRAINED, heat } from './heat';
import { MUSCLES } from './types';

/* La figura se prueba con el archivo de verdad: lo que hay que saber es si lo
   que se descarga en el móvil tiene todos los músculos y están en su sitio. */
const file = gunzipSync(readFileSync(new URL('../assets/cuerpo.bin', import.meta.url)));
const fig = decodeFigure(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const vertices = fig.matOf.length;
const PORTIONS = Object.keys(HEAD_BY_ID).sort();

describe('la malla', () => {
  it('llega entera', () => {
    expect(fig.vertices.byteLength).toBe(vertices * STRIDE);
    expect(fig.points).toHaveLength(vertices * 3);
    expect(fig.indices.length % 3).toBe(0);
    expect(fig.indices.length / 3).toBeGreaterThan(50_000);
    let top = 0;
    for (const i of fig.indices) top = Math.max(top, i);
    expect(top).toBe(vertices - 1);
  });

  it('mide lo que una persona y ocupa solo la mitad derecha', () => {
    let low = Infinity;
    let high = -Infinity;
    let across = -Infinity;
    for (let i = 0; i < vertices; i++) {
      across = Math.max(across, fig.points[i * 3] as number);
      low = Math.min(low, fig.points[i * 3 + 2] as number);
      high = Math.max(high, fig.points[i * 3 + 2] as number);
    }
    expect(high - low).toBeGreaterThan(1650);
    expect(high - low).toBeLessThan(1800);
    // Algún músculo del cuello cruza un poco la línea media, y ya está.
    expect(across).toBeLessThan(12);
  });

  it('tiene normales de largo uno, salvo donde se dobla del todo', () => {
    let odd = 0;
    for (let i = 0; i < vertices; i++) {
      const l = Math.hypot(...fig.normals.subarray(i * 3, i * 3 + 3));
      if (Math.abs(l - 1) > 1e-3) odd++;
    }
    expect(odd).toBeLessThan(vertices * 0.001);
  });

  it('reparte los triángulos en tramos seguidos, uno detrás de otro', () => {
    let at = 0;
    for (const run of fig.runs) {
      expect(run.from).toBe(at);
      at += run.count;
      expect(fig.matOf[fig.indices[run.from] as number]).toBe(run.mat);
    }
    expect(at).toBe(fig.indices.length);
    // Cada material de una vez: así se pinta con pocas llamadas.
    expect(fig.runs.length).toBe(new Set(fig.runs.map((r) => r.mat)).size);
  });

  it('no se sale de la textura', () => {
    const u16 = new Uint16Array(fig.vertices);
    const u8 = new Uint8Array(fig.vertices);
    let plain = 0;
    for (let i = 0; i < vertices; i++) {
      const axis = u8[i * STRIDE + 7] as number;
      if (axis === NO_AXIS) {
        plain++;
        continue;
      }
      expect(axis).toBeLessThan(NO_AXIS);
      expect(u16[(i * STRIDE) / 2 + 8]).toBeGreaterThan(0);
      expect(u16[(i * STRIDE) / 2 + 9]).toBeGreaterThan(0);
    }
    // Sin textura solo va la base: la cabeza, las manos, los pies y el fondo.
    const base = fig.matOf.reduce((n, m) => n + (m === fig.skin ? 1 : 0), 0);
    expect(plain).toBe(base);
  });
});

describe('los músculos', () => {
  it('están todas las porciones que mide la app, y ninguna más', () => {
    expect([...fig.mats].sort()).toEqual(PORTIONS);
  });

  it.each(PORTIONS)('%s se ve y se puede tocar', (id) => {
    const at = facing(fig, id);
    expect(at.pin).not.toBeNull();
    const pin = at.pin as { point: Vec3; normal: Vec3 };
    // La cámara delante del cartel, a una distancia normal.
    const camera: Camera = { yaw: at.yaw, target: pin.point, distance: 1500, aspect: 0.75 };
    const ray = rayAt(camera, 0, 0);
    const covers = COVERED_BY[id] ?? [];
    const solid = (m: number) => {
      const other = fig.mats[m];
      return !other || (!covers.includes(other) && (other === id || !COVERED_BY[other]));
    };
    const hit = castRay(fig, ray.from, ray.dir, solid);
    expect(fig.mats[hit?.mat ?? -1]).toBe(id);
  });

  it('cada grupo tiene su ángulo', () => {
    for (const muscle of MUSCLES) expect(fig.yaw[muscle]).toBeTypeOf('number');
    // De lo más evidente: el pecho de frente y la espalda por detrás.
    expect(facing(fig, 'pecho').yaw).toBe(0);
    expect(Math.abs(facing(fig, 'espalda').yaw)).toBeCloseTo(Math.PI);
  });

  it('mira el otro brazo con el mismo ángulo del revés', () => {
    const left = facing(fig, 'hombro.lateral', 1);
    const right = facing(fig, 'hombro.lateral', -1);
    expect(left.yaw).toBeCloseTo(-right.yaw);
    expect(left.pin?.point[0]).toBeGreaterThan(0);
    expect(right.pin?.point[0]).toBeCloseTo(-(left.pin?.point[0] as number));
  });

  it('un toque al aire no elige nada', () => {
    const camera: Camera = { yaw: 0, target: AXIS, distance: FAR, aspect: 0.75 };
    const ray = rayAt(camera, 0.95, 0.95);
    expect(castRay(fig, ray.from, ray.dir, () => true)).toBeNull();
  });
});

describe('la cámara', () => {
  const camera: Camera = { yaw: 0.7, target: [30, -40, 900], distance: 1600, aspect: 0.8 };

  it('un rayo pasa por el punto de pantalla del que sale', () => {
    const { from, dir } = rayAt(camera, 0.4, -0.6);
    const there = from.map((x, k) => x + (dir[k] as number) * 1500) as Vec3;
    const seen = screenOf(camera, there);
    expect(seen.x).toBeCloseTo(0.4);
    expect(seen.y).toBeCloseTo(-0.6);
  });

  it('con el cuerpo entero no hay adónde ir, y de cerca sí', () => {
    const far = within([200, 0, 1500], FAR, 0.75);
    expect(far[0]).toBeCloseTo(AXIS[0]);
    expect(far[2]).toBeCloseTo(AXIS[2]);
    expect(within([200, 0, 1500], NEAR, 0.75)[0]).toBeGreaterThan(150);
    // Pero nunca hasta perder la figura.
    expect(within([5000, 0, 9000], NEAR, 0.75)[2]).toBeLessThan(1700);
  });

  it.each(MUSCLES)('el encuadre de %s lo deja entero en pantalla', (muscle) => {
    for (const aspect of [0.6, 0.75, 1, 1.6]) {
      const view = { ...frame(fig, muscle, aspect), aspect };
      expect(view.distance).toBeGreaterThanOrEqual(NEAR);
      expect(view.distance).toBeLessThanOrEqual(FAR);
      const box = boxOf(fig, muscle);
      if (!box) throw new Error('sin caja');
      const side = view.target[0] > 40 ? -1 : 1;
      for (const x of [box.min[0], box.max[0]]) {
        for (const y of [box.min[1], box.max[1]]) {
          for (const z of [box.min[2], box.max[2]]) {
            const at = screenOf(view, [x * side, y, z]);
            expect(Math.abs(at.x)).toBeLessThan(1.04);
            expect(Math.abs(at.y)).toBeLessThan(1.04);
          }
        }
      }
    }
  });
});

describe('los muelles', () => {
  const run = (fps: number, seconds: number) => {
    const s = { ...chase(0), goal: 10, response: 0.5 };
    let peak = 0;
    for (let t = 0; t < seconds * fps; t++) {
      settle(s, 1 / fps, 1e-6);
      peak = Math.max(peak, s.x);
    }
    return { x: s.x, peak };
  };

  it('van igual a 30, 60 y 120 fotogramas por segundo', () => {
    expect(run(60, 0.2).x).toBeCloseTo(run(120, 0.2).x, 6);
    expect(run(30, 0.2).x).toBeCloseTo(run(120, 0.2).x, 6);
  });

  it('llegan sin pasarse y se paran', () => {
    const s = { ...chase(0), goal: 10, response: 0.5 };
    let frames = 0;
    while (settle(s, 1 / 60, 0.01)) {
      expect(s.x).toBeLessThanOrEqual(10);
      if (++frames > 600) throw new Error('no se para');
    }
    expect(s).toMatchObject({ x: 10, v: 0, goal: null });
    expect(settle(s, 1 / 60, 0.01)).toBe(false);
  });

  it('salen con la velocidad del dedo y frenan solos', () => {
    const s = chase(1);
    glide(s, 2);
    settle(s, 1 / 1000, 1e-9);
    expect(s.v).toBeCloseTo(2, 1);
    for (let i = 0; i < 400; i++) settle(s, 1 / 60, 1e-6);
    expect(s.x).toBeCloseTo(1 + 2 * 0.3);
  });

  it('giran por el camino corto', () => {
    expect(nearestTurn(0, Math.PI * 1.9)).toBeCloseTo(-Math.PI * 0.1);
    expect(nearestTurn(Math.PI * 4, 0)).toBeCloseTo(Math.PI * 4);
  });
});

describe('los colores', () => {
  const colorOf = () => '#ff0000';
  const plain = { theme: 'claro', colorOf, focus: null, detail: false, lit: null } as const;

  it('hay uno por pieza, contando el músculo que no se mide y la base', () => {
    expect(paintOf(fig, plain)).toHaveLength(fig.mats.length + 2);
  });

  it('en el detalle solo lleva color el grupo elegido', () => {
    const paint = paintOf(fig, { ...plain, focus: 'pecho', detail: true });
    fig.mats.forEach((id, i) => {
      const red = paint[i]?.color[0] === 1 && paint[i]?.color[1] === 0;
      expect(red).toBe(muscleOf(id) === 'pecho');
    });
  });

  it('elegir una porción profunda aparta las que tiene encima', () => {
    const at = (id: string) => fig.mats.indexOf(id);
    const paint = paintOf(fig, { ...plain, focus: 'espalda', detail: true, lit: 'espalda.romboides' });
    expect(paint[at('espalda.trapecio-med')]?.solid).toBe(0);
    expect(paint[at('espalda.dorsal')]?.solid).toBe(1);
    expect(paint[at('espalda.romboides')]).toMatchObject({ solid: 1, sink: 0, glow: 1 });
    // Sin elegirla, se queda por debajo y no asoma.
    const closed = paintOf(fig, plain);
    expect(closed[at('espalda.romboides')]?.sink).toBeGreaterThan(0);
    expect(closed.every((p) => p.solid === 1)).toBe(true);
  });

  /* Luminosidad de OKLab: lo que cambia una escala cuando se ve en gris. */
  const lightness = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as Vec3;
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  };

  it.each(['claro', 'oscuro'] as const)('la escala en %s cambia de luz siempre en el mismo sentido', (theme) => {
    const L = Array.from({ length: 21 }, (_, i) => lightness(heat(i / 20, theme)));
    const sign = theme === 'claro' ? -1 : 1;
    for (let i = 1; i < L.length; i++) expect(((L[i] as number) - (L[i - 1] as number)) * sign).toBeGreaterThan(0);
    const stops = HEAT[theme].map(lightness);
    for (let i = 1; i < stops.length; i++) {
      expect(Math.abs((stops[i] as number) - (stops[i - 1] as number))).toBeGreaterThan(0.06);
    }
  });

  it('se queda en los extremos fuera de rango', () => {
    expect(heat(-1, 'claro')).toBe(heat(0, 'claro'));
    expect(heat(3, 'oscuro')).toBe(heat(1, 'oscuro'));
    expect(heat(0, 'claro').toUpperCase()).toBe(HEAT.claro[0]);
    expect(heat(1, 'claro').toUpperCase()).toBe(HEAT.claro[4]);
    expect(UNTRAINED.claro).not.toBe(heat(0, 'claro'));
  });
});
