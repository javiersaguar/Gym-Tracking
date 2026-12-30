import { describe, expect, it } from 'vitest';
import { clock, duration, kilos, listed, percent, plural, setText, shortDate, signed, signedPct, tonnage } from './format';

/* El espacio entre la cifra y su unidad no se parte. Aquí se escribe con «_»
   para que se vea dónde va. */
const nb = (text: string) => text.replaceAll('_', '\u00a0');

describe('cifras con su unidad', () => {
  it('la unidad no se queda sola en la línea siguiente', () => {
    expect(kilos(42.5)).toBe(nb('42,5_kg'));
    expect(tonnage(940)).toBe(nb('940_kg'));
    expect(tonnage(106_240)).toBe(nb('106,2_t'));
    expect(percent(7.4)).toBe(nb('7_%'));
    expect(percent(4.2, 1)).toBe(nb('4,2_%'));
  });

  it('el signo es de verdad y el cero no lleva', () => {
    expect(signed(2.5)).toBe('+2,5');
    expect(signed(-1)).toBe('\u22121');
    expect(signed(0.02)).toBe('0');
    expect(signedPct(-3.4)).toBe(nb('\u22123_%'));
  });

  it('una duración corta no sale como cero', () => {
    expect(duration(20)).toBe(nb('<_1_min'));
    expect(duration(48 * 60)).toBe(nb('48_min'));
    expect(duration(72 * 60)).toBe(nb('1_h 12_min'));
    expect(duration(3599)).toBe(nb('1_h'));
    expect(duration(7200)).toBe(nb('2_h'));
    expect(clock(184.6)).toBe('3:05');
  });
});

describe('una serie en una línea', () => {
  it('con peso, y sin él', () => {
    expect(setText({ weight: 40, reps: 8 })).toBe(nb('40_kg_×_8'));
    expect(setText({ weight: 0, reps: 12 })).toBe('12 repeticiones');
    expect(setText({ weight: 0, reps: 1 })).toBe('1 repetición');
  });

  it('por lados solo se alarga cuando los lados son distintos', () => {
    expect(setText({ weight: 23, reps: 7, right: { weight: 23, reps: 7 } })).toBe(nb('23_kg_×_7'));
    expect(setText({ weight: 23, reps: 7, right: { weight: 23, reps: 6 } })).toBe(nb('23_kg_×_7/6'));
    expect(setText({ weight: 23, reps: 7, right: { weight: 20, reps: 8 } })).toBe(nb('23_×_7 / 20_×_8_kg'));
    expect(setText({ weight: 0, reps: 7, right: { weight: 0, reps: 6 } })).toBe(nb('7/6_reps'));
  });
});

describe('palabras', () => {
  it('une listas como se dicen', () => {
    expect(listed(['pecho'])).toBe('pecho');
    expect(listed(['pecho', 'hombro', 'tríceps'])).toBe('pecho, hombro y tríceps');
    /* Delante de «i» la conjunción cambia. */
    expect(listed(['espalda', 'isquios'])).toBe('espalda e isquios');
  });

  it('cuenta en singular, en plural y con mitades', () => {
    expect(plural(1, 'serie')).toBe('1 serie');
    expect(plural(4, 'serie')).toBe('4 series');
    expect(plural(83.5, 'serie')).toBe('83,5 series');
  });

  it('la fecha corta lleva el año solo si no es este', () => {
    const now = new Date(2026, 11, 30).getTime();
    expect(shortDate(new Date(2026, 11, 4).getTime(), now)).toBe('4 dic');
    expect(shortDate(new Date(2025, 11, 4).getTime(), now)).toMatch(/^4 dic 25$/);
  });
});
