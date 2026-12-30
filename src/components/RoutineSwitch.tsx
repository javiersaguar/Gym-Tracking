import { useMemo, useState } from 'react';
import { cycleState, switchRoutine } from '../lib/actions';
import { haptic } from '../lib/hooks';
import { activeRoutine } from '../lib/routine';
import type { Routine, Store } from '../lib/types';
import { Sheet } from './Sheet';
import { Icon, type IconName } from './icons';
import { TextButton, cx } from './ui';

const placeIcon = (r: Routine): IconName => (r.place === 'Pueblo' ? 'pueblo' : 'ciudad');

/**
 * La rutina en uso, y el sitio donde cambiarla. Cada una sigue por el día en
 * que la dejaste: irte al pueblo una semana no descoloca el ciclo de siempre.
 */
export function RoutineSwitch({ store, onManage, className }: { store: Store; onManage?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const current = activeRoutine(store);
  const next = useMemo(
    () => (open ? new Map(store.routines.map((r) => [r.id, cycleState({ ...store, routineId: r.id }).day])) : null),
    [open, store],
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptic(8);
          setOpen(true);
        }}
        aria-label={`Rutina en uso: ${current.name}. Cambiar`}
        className={cx(
          'pressable inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-sunken pl-3 pr-3.5 text-caption font-semibold text-ink max-[359px]:gap-1 max-[359px]:px-2 max-[359px]:text-[12px]',
          className,
        )}
      >
        <Icon name={placeIcon(current)} className="h-4 w-4 text-accent" />
        <span className="truncate">{current.name}</span>
        <Icon name="abajo" className="h-3 w-3 text-ink-faint" />
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="¿Qué rutina sigues ahora?">
        <div className="grid grid-cols-1 gap-2 pb-2">
          {store.routines.map((r) => {
            const active = r.id === current.id;
            const day = next?.get(r.id);
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  haptic(12);
                  switchRoutine(r.id);
                  setOpen(false);
                }}
                className={cx(
                  'pressable flex items-center gap-4 rounded-xl border p-4 text-left',
                  active ? 'border-accent bg-accent-wash' : 'border-line hover:bg-sunken',
                )}
              >
                <Icon name={placeIcon(r)} className={cx('h-6 w-6', active ? 'text-accent' : 'text-ink-muted')} />
                <span className="min-w-0 flex-1">
                  <span className="block text-title font-semibold text-ink">{r.name}</span>
                  {day && (
                    <span className="mt-0.5 block text-caption text-ink-muted">
                      Toca el día {day.index} de {r.days.length}, {day.name.toLowerCase()}
                    </span>
                  )}
                </span>
                {active && <Icon name="hecho" className="h-5 w-5 text-accent" />}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-caption text-ink-muted">Cada una sigue por el día en que la dejaste.</p>
        {onManage && (
          <TextButton
            className="mt-2"
            icon="adelante"
            onClick={() => {
              setOpen(false);
              onManage();
            }}
          >
            Editar las rutinas
          </TextButton>
        )}
      </Sheet>
    </>
  );
}
