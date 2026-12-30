import { useLayoutEffect, useRef } from 'react';
import { haptic } from '../lib/hooks';
import type { Day } from '../lib/types';
import { Icon } from './icons';
import { cx } from './ui';

/** Los días del ciclo en fila. Se abre con el que toca ya a la vista. */
export function DayStrip({
  days,
  selected,
  today,
  onPick,
  trailing,
}: {
  days: Day[];
  selected: string | null;
  /** El que toca ahora, si no es el elegido. */
  today?: string;
  onPick: (day: Day) => void;
  trailing?: React.ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const focus = selected ?? today;
  const first = useRef(true);
  useLayoutEffect(() => {
    const box = strip.current;
    const el = box?.querySelector<HTMLElement>(`[data-day="${CSS.escape(focus ?? '')}"]`);
    if (!box || !el) return;
    /* Solo en horizontal: `scrollIntoView` movería también la página. */
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: first.current ? 'auto' : 'smooth' });
    first.current = false;
  }, [focus]);

  return (
    <div ref={strip} className="no-scrollbar relative -mx-5 flex gap-2 overflow-x-auto px-5 py-0.5">
      {days.map((d) => {
        const on = d.id === selected;
        return (
          <button
            key={d.id}
            type="button"
            data-day={d.id}
            aria-pressed={on}
            aria-label={`Día ${d.index}, ${d.name}${d.id === today ? ', es el que toca' : ''}`}
            onClick={() => {
              haptic(8);
              onPick(d);
            }}
            className={cx(
              'pressable relative flex h-[4.25rem] shrink-0 flex-col justify-between rounded-lg px-3 py-2.5 text-left',
              d.rest ? 'min-w-[3.5rem]' : 'min-w-[5rem]',
              on ? 'bg-accent text-paper' : 'bg-sunken',
            )}
          >
            <span className={cx('tnum flex items-center gap-1.5 text-caption font-semibold', on ? 'text-paper' : 'text-ink-muted')}>
              {d.index}
              {/* Punto con significado: marca el día que toca. */}
              {d.id === today && !on && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
            </span>
            {d.rest ? (
              <Icon name="descanso" className={cx('h-5 w-5', on ? 'text-paper' : 'text-ink-faint')} />
            ) : (
              <span className={cx('text-body font-semibold', on ? 'text-paper' : 'text-ink')}>{d.short}</span>
            )}
          </button>
        );
      })}
      {trailing}
    </div>
  );
}
