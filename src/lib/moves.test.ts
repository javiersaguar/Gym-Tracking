import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from './body3d';
import { LOOK_STRIDE, decodeMoveFigure } from './moveFigure';
import { LENS } from './moveRenderer';
import { framing, lookOf } from './moveStage';
import { MOVES, type Move } from './moves';
import { BONES, createRig, dot, sub } from './rig';
import { CATALOG_IDS, isUnilateral } from './routine';

/* Lo que se comprueba aquí es lo que se notaría al mirar: que cada ejercicio
   del catálogo tiene su gesto, que las manos agarran lo que tienen que agarrar,
   que nadie se hunde en el suelo y que nada pega un salto a mitad de camino. */
const file = gunzipSync(readFileSync(new URL('../assets/gestos.bin', import.meta.url)));
const fig = decodeMoveFigure(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const rig = createRig(fig.skeleton);
const vertices = fig.shape.length / 6;
const all = Object.entries(MOVES);
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const far = (a: Vec3, b: Vec3) => Math.hypot(...sub(a, b));

describe('la figura articulada', () => {
  it('llega entera', () => {
    expect(vertices).toBeGreaterThan(8000);
    expect(fig.look).toHaveLength(vertices * LOOK_STRIDE);
    let top = 0;
    for (const i of fig.indices) top = Math.max(top, i);
    expect(top).toBe(vertices - 1);
  });

  it('cada punto cuelga de huesos que existen y sus pesos suman uno', () => {
    for (let i = 0; i < vertices; i++) {
      const at = i * LOOK_STRIDE;
      const weights = fig.look.subarray(at + 4, at + 8);
      const sum = weights.reduce((a, b) => a + b, 0);
      if (sum !== 252) expect.fail(`el punto ${i} pesa ${sum}`);
      for (let k = 0; k < 4; k++) expect(fig.look[at + k]).toBeLessThan(BONES.length);
      expect(fig.look[at + 8]).toBeLessThan(fig.mats.length + 2);
    }
  });
});

describe('el catálogo', () => {
  it('tiene un gesto por ejercicio, ni uno más ni uno menos', () => {
    expect(Object.keys(MOVES).sort()).toEqual([...CATALOG_IDS].sort());
  });

  it('colorea algún músculo en todos, y un solo lado en los que son a una mano', () => {
    for (const [id, move] of all) {
      const look = lookOf(id, fig, 'claro');
      const rest = look.figure[fig.other]?.join();
      expect(look.figure).toHaveLength(fig.mats.length + 2);
      expect(look.figure.filter((c, i) => i < fig.mats.length && c.join() !== rest).length, id).toBeGreaterThan(0);
      expect(look.idle != null, id).toBe(!!move.solo);
      if (look.idle) expect(new Set(look.idle.slice(0, fig.mats.length).map(String)).size, id).toBe(1);
      if (isUnilateral(id)) expect(move.solo, id).toBe(true);
    }
  });
});

describe.each(all)('%s', (_, move: Move) => {
  it('agarra lo que tiene que agarrar y pisa donde tiene que pisar', () => {
    for (const t of steps(10)) {
      const pose = move.pose(t);
      const { joints } = rig.solve(pose);
      joints.forEach((side, i) => {
        const hand = pose.hands[i as 0 | 1];
        const foot = pose.feet[i as 0 | 1];
        if ('at' in hand) expect(far(hand.at, side.puno), `mano ${i} en ${t}`).toBeLessThan(12);
        if ('at' in foot) expect(far(foot.at, side.planta), `pie ${i} en ${t}`).toBeLessThan(6);
        expect(Math.min(side.planta[2], side.dedos[2] - 12), `suelo en ${t}`).toBeGreaterThan(-8);
      });
    }
  });

  it('se mueve sin saltos', () => {
    let before = rig.solve(move.pose(0));
    for (const t of steps(50).slice(1)) {
      const now = rig.solve(move.pose(t));
      for (let b = 0; b < now.bones.length; b += 8) {
        const [q, d] = [now.bones.subarray(b, b + 4), now.bones.subarray(b + 4, b + 8)];
        expect(Math.hypot(...q)).toBeCloseTo(1, 4);
        // Un cuaternión dual solo es un giro con desplazamiento si sus mitades son perpendiculares.
        expect(Math.abs(q.reduce((s, x, i) => s + x * (d[i] as number), 0))).toBeLessThan(0.1);
        const was = before.bones.subarray(b, b + 4);
        const same = Math.min(1, Math.abs(q.reduce((s, x, i) => s + x * (was[i] as number), 0)));
        expect((2 * Math.acos(same) * 180) / Math.PI, `hueso ${BONES[(b / 8) % BONES.length]} en ${t}`).toBeLessThan(14);
      }
      now.joints.forEach((side, i) => {
        for (const [name, at] of Object.entries(side)) {
          const was = before.joints[i]?.[name as keyof typeof side] as Vec3;
          expect(far(at, was), `${name} en ${t}`).toBeLessThan(45);
        }
      });
      before = now;
    }
  });

  it('cabe entero en el encuadre, de frente y girado', () => {
    for (const aspect of [1, 1.5]) {
      for (const turn of [0, 70, 200]) {
        const view = framing(move, rig, aspect, turn);
        const [c, s] = [Math.cos(view.yaw), Math.sin(view.yaw)];
        const [cp, sp] = [Math.cos(view.pitch), Math.sin(view.pitch)];
        for (const t of steps(4)) {
          for (const side of rig.solve(move.pose(t)).joints) {
            for (const [name, p] of Object.entries(side)) {
              const q = sub(p, view.target);
              const deep = view.distance - dot(q, [-s * cp, -c * cp, sp]);
              const x = dot(q, [c, -s, 0]) / (deep * LENS * aspect);
              const y = dot(q, [s * sp, c * sp, cp]) / (deep * LENS);
              expect(Math.max(Math.abs(x), Math.abs(y)), `${name} en ${t}`).toBeLessThan(1);
            }
          }
        }
      }
    }
  });

  it('dibuja el material sin números rotos', () => {
    for (const t of steps(4)) {
      const gear = move.gear(t, rig.solve(move.pose(t)));
      for (const g of gear) {
        expect([...g.at, ...g.turn, ...g.stretch].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...g.turn)).toBeCloseTo(1, 4);
      }
    }
  });
});
