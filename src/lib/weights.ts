import { plateScale } from './routine';

/** Primer tramo común. A partir de 68 kg los dos jalones usan placas dobles. */
const common = [5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 50, 54, 59, 64, 68];
export const MAX_WEIGHT = 500;

function stack(jalon: boolean): number[] {
  const weights = [...common];
  let weight = 68;
  for (let i = 0; ; i++) {
    weight += jalon ? 9 : i % 2 === 0 ? 5 : 4;
    if (weight > MAX_WEIGHT) return weights;
    weights.push(weight);
  }
}

const stacks = { normal: stack(false), jalon: stack(true) };

/** Si va por placas. Lo demás se carga con discos. */
export function plated(id: string, place?: string): boolean {
  return plateScale(id, place) != null;
}

/** Desde una cifra manual o antigua, salta a la primera placa en esa dirección. */
export function nextWeight(id: string, current: number, direction: 1 | -1, step: number, place?: string): number {
  const scale = plateScale(id, place);
  if (!scale) return Math.max(0, Math.min(MAX_WEIGHT, current + direction * step));
  const weights = stacks[scale];
  if (direction === 1) return weights.find((weight) => weight > current) ?? current;
  for (let i = weights.length - 1; i >= 0; i--) {
    if (weights[i]! < current) return weights[i]!;
  }
  return 0;
}

/** El ejemplo usa las mismas placas que los controles de la sesión. */
export function nearestWeight(id: string, target: number, step: number, place?: string): number {
  const scale = plateScale(id, place);
  if (!scale) return Math.max(step, Math.round(target / step) * step);
  return stacks[scale].reduce((best, weight) =>
    Math.abs(weight - target) < Math.abs(best - target) ? weight : best,
  );
}
