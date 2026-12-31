import { describe, expect, it } from 'vitest';
import { CATALOG_IDS, plateScale, VILLAGE_PLACE } from './routine';
import { nextWeight, nearestWeight } from './weights';

const common = [0, 5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 50, 54, 59, 64, 68];
const normal = [...common, 73, 77, 82, 86, 91, 95, 100, 104];
const jalon = [...common, 77, 86, 95, 104, 113];

describe('pesos de la sesión', () => {
  it('recorre las placas de cada máquina y polea en ambos sentidos', () => {
    for (const id of CATALOG_IDS) {
      if (!plateScale(id)) continue;
      const weights = plateScale(id) === 'jalon' ? jalon : normal;
      for (let i = 1; i < weights.length; i++) {
        expect(nextWeight(id, weights[i - 1]!, 1, 2.5)).toBe(weights[i]);
        expect(nextWeight(id, weights[i]!, -1, 2.5)).toBe(weights[i - 1]);
      }
    }
  });

  it('los dos jalones saltan de 68 a 77 y las elevaciones laterales usan discos en Gimnasio', () => {
    expect(nextWeight('jalon-cerrado', 68, 1, 2.5)).toBe(77);
    expect(nextWeight('jalon-pecho', 68, 1, 2.5)).toBe(77);
    expect(nextWeight('laterales-maquina', 68, 1, 2.5)).toBe(70.5);
    expect(nextWeight('laterales-polea', 68, 1, 2.5)).toBe(70.5);
  });

  it('solo los ejercicios elegidos usan placas en Gimnasio y Pueblo conserva sus escalas', () => {
    const ids = CATALOG_IDS.filter((id) => plateScale(id));
    expect(ids).toEqual([
      'jalon-cerrado', 'jalon-pecho', 'gironda-uni', 'pull-over', 'hombro-posterior',
      'predicador-maquina', 'curl-bayesian', 'contractora', 'extension-triceps', 'triceps-nuca',
      'aductor', 'femoral-sentado', 'extension-cuadriceps', 'abs-maquina',
    ]);
    for (const id of ['laterales-maquina', 'curl-femoral', 'press-plano-maquina']) {
      expect(nextWeight(id, 68, 1, 2.5, 'Gimnasio')).toBe(70.5);
      expect(nextWeight(id, 68, 1, 2.5, VILLAGE_PLACE)).toBe(73);
    }
  });

  it('la prensa y la jaca se cargan con discos en los dos gimnasios', () => {
    for (const id of ['prensa', 'jaca']) {
      for (const place of ['Gimnasio', VILLAGE_PLACE]) {
        expect(nextWeight(id, 100, 1, 2.5, place)).toBe(102.5);
        expect(nextWeight(id, 100, -1, 5, place)).toBe(95);
      }
    }
  });

  it('desde un peso manual se elige la siguiente placa en la dirección pulsada', () => {
    expect(nextWeight('gironda-uni', 22.5, 1, 2.5)).toBe(23);
    expect(nextWeight('gironda-uni', 22.5, -1, 2.5)).toBe(18);
    expect(nextWeight('jalon-pecho', 73, -1, 2.5)).toBe(68);
    expect(nextWeight('jalon-pecho', 73, 1, 2.5)).toBe(77);
    expect(nearestWeight('jalon-pecho', 72, 2.5)).toBe(68);
  });

  it('mantiene el salto configurable en barras, multipower y peso libre', () => {
    for (const id of ['remo-t', 'curl-barra-z', 'press-inclinado-smith', 'press-plano-smith', 'rumano']) {
      expect(nextWeight(id, 40, 1, 2.5)).toBe(42.5);
      expect(nextWeight(id, 40, -1, 1.5)).toBe(38.5);
    }
  });
});
