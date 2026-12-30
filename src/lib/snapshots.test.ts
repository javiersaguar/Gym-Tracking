import { describe, expect, it } from 'vitest';
import { toDrop, type SnapshotInfo, type SnapshotReason } from './snapshots';

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 30, 12).getTime();
const info = (at: number, reason: SnapshotReason): SnapshotInfo => ({ at, reason, sessions: 10, bytes: 1000 });

describe('qué copias se guardan', () => {
  it('una por día de entreno: la última de cada día', () => {
    const list = [info(T0, 'entreno'), info(T0 - 3600_000, 'entreno'), info(T0 - DAY, 'entreno')];
    expect(toDrop(list)).toEqual([T0 - 3600_000]);
  });

  it('siete días de entreno como mucho', () => {
    const list = Array.from({ length: 10 }, (_, i) => info(T0 - i * DAY, 'entreno'));
    expect(toDrop(list)).toEqual([T0 - 7 * DAY, T0 - 8 * DAY, T0 - 9 * DAY]);
  });

  it('entrenar mucho no se lleva las de antes de actualizar', () => {
    const list = [
      info(T0 - 90 * DAY, 'actualizar'),
      ...Array.from({ length: 9 }, (_, i) => info(T0 - i * DAY, 'entreno')),
    ];
    expect(toDrop(list)).not.toContain(T0 - 90 * DAY);
  });

  it('sin nada que tirar, no tira nada', () => {
    expect(toDrop([])).toEqual([]);
    expect(toDrop([info(T0, 'importar'), info(T0 - 1000, 'importar')])).toEqual([]);
  });
});
