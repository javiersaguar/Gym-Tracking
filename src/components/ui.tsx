import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx } from '../lib/cx';
import { haptic } from '../lib/hooks';
import { Icon, type IconName } from './icons';

export { cx };

/* ── Botón ───────────────────────────────────────────────────────────────── */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'quiet' | 'accent' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  /** Vibración corta al pulsar. Solo en lo que confirma algo. */
  buzz?: boolean;
  icon?: IconName;
};

const VARIANT: Record<NonNullable<ButtonProps['variant']>, string> = {
  /* Tinta sobre papel: la acción principal de la pantalla, y solo una. */
  primary: 'bg-ink text-paper hover:bg-ink-soft font-semibold',
  outline: 'border border-line-strong bg-paper text-ink hover:bg-sunken font-medium',
  quiet: 'text-ink-muted hover:bg-sunken hover:text-ink font-medium',
  accent: 'bg-accent text-paper hover:bg-accent-deep font-semibold',
  danger: 'bg-bad-wash text-bad-ink font-semibold',
};

const SIZE: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 gap-1.5 px-3 text-caption',
  md: 'h-11 gap-2 px-4 text-body',
  lg: 'h-[3.25rem] gap-2 px-6 text-title',
};

export function Button({
  variant = 'outline',
  size = 'md',
  block,
  buzz,
  icon,
  className,
  onPointerDown,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      onPointerDown={(e) => {
        if (buzz) haptic();
        onPointerDown?.(e);
      }}
      className={cx(
        'pressable inline-flex select-none items-center justify-center whitespace-nowrap rounded-lg',
        'disabled:pointer-events-none disabled:opacity-40',
        SIZE[size],
        VARIANT[variant],
        block && 'w-full',
        className,
      )}
    >
      {icon && <Icon name={icon} className="h-[1.1em] w-[1.1em]" />}
      {children}
    </button>
  );
}

/** Botón de un solo icono, con 44 px de zona táctil aunque se vea más pequeño. */
export function IconButton({
  icon,
  label,
  className,
  iconClass,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: IconName; label: string; iconClass?: string }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      className={cx(
        'pressable grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-muted',
        'hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30',
        className,
      )}
    >
      <Icon name={icon} className={iconClass ?? 'h-5 w-5'} />
    </button>
  );
}

/* ── Superficies y títulos ───────────────────────────────────────────────── */

export function Card({
  children,
  className,
  as: As = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'li' | 'article';
}) {
  return <As className={cx('card', className)}>{children}</As>;
}

export function PageTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <header>
      <h1 className="font-display text-display-lg">{children}</h1>
      {hint && <p className="mt-2 max-w-md text-body text-ink-muted">{hint}</p>}
    </header>
  );
}

/** Título de sección. Frase normal y con peso: en versalitas pequeñas todas las
 *  secciones pesaban lo mismo y no se encontraba nada de un vistazo. */
export function SectionTitle({ children, hint, action }: { children: ReactNode; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4">
      <div className="flex min-h-[1.75rem] items-center justify-between gap-3">
        <h2 className="text-title font-semibold">{children}</h2>
        {action}
      </div>
      {hint && <p className="mt-1 max-w-md text-caption text-ink-muted">{hint}</p>}
    </div>
  );
}

/** Enlace de texto que acompaña a un título o cierra una tarjeta. */
export function TextButton({
  children,
  onClick,
  className,
  icon,
}: {
  children: ReactNode;
  onClick: () => void;
  className?: string;
  icon?: IconName;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'pressable -mx-2 inline-flex min-h-[2.25rem] items-center gap-1.5 rounded-lg px-2 text-caption font-semibold text-accent hover:text-accent-deep',
        className,
      )}
    >
      {children}
      {icon && <Icon name={icon} className="h-3 w-3" />}
    </button>
  );
}

export function Rule({ className }: { className?: string }) {
  return <hr className={cx('border-0 border-t border-line', className)} />;
}

/* ── Cifra ───────────────────────────────────────────────────────────────── */

const TONE = {
  default: 'text-ink',
  accent: 'text-accent',
  good: 'text-good-ink',
  warn: 'text-warn-ink',
} as const;

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = 'default',
  size = 'md',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  tone?: keyof typeof TONE;
  size?: 'md' | 'lg';
}) {
  return (
    <div className="min-w-0">
      <div className="truncate text-caption text-ink-muted">{label}</div>
      <div
        className={cx(
          'tnum mt-1.5 flex items-baseline gap-1 font-semibold',
          size === 'lg' ? 'text-figure-lg' : 'text-figure',
          TONE[tone],
        )}
      >
        <span className="truncate">{value}</span>
        {unit && <span className="text-caption font-normal text-ink-faint">{unit}</span>}
      </div>
      {hint && <div className="mt-1.5 text-micro text-ink-faint">{hint}</div>}
    </div>
  );
}

/* ── Etiqueta ────────────────────────────────────────────────────────────── */

const PILL = {
  neutral: 'bg-sunken text-ink-muted',
  accent: 'bg-accent-wash text-accent-deep',
  good: 'bg-good-wash text-good-ink',
  warn: 'bg-warn-wash text-warn-ink',
  bad: 'bg-bad-wash text-bad-ink',
} as const;

export type PillTone = keyof typeof PILL;

export function Pill({
  children,
  tone = 'neutral',
  icon,
  className,
}: {
  children: ReactNode;
  tone?: PillTone;
  icon?: IconName;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-micro font-semibold',
        PILL[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} className="h-3 w-3" />}
      {children}
    </span>
  );
}

/* ── Vacío ───────────────────────────────────────────────────────────────── */

export function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 py-10">
      <p className="font-display text-display text-ink">{title}</p>
      {body && <p className="max-w-sm text-body text-ink-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* ── Elegir uno entre varios ─────────────────────────────────────────────── */

/**
 * El fondo activo es una sola pieza que se desliza de una opción a otra, no un
 * color que se enciende y se apaga en cada una: el cambio se lee como un
 * movimiento.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
  className?: string;
}) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="group"
      aria-label={label}
      className={cx('relative grid auto-cols-fr grid-flow-col rounded-lg bg-sunken p-1', className)}
    >
      <span
        aria-hidden
        className="glide absolute bottom-1 left-1 top-1 rounded-sm bg-paper shadow-thumb"
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
      />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              if (active) return;
              haptic(8);
              onChange(o.value);
            }}
            aria-pressed={active}
            className={cx(
              'relative min-w-0 truncate rounded-sm px-1 py-2 text-caption font-semibold transition-colors duration-pop max-[359px]:px-0.5 max-[359px]:text-[12px]',
              active ? 'text-ink' : 'text-ink-faint hover:text-ink-muted',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Apartados de una pantalla. Cada uno mide lo que mide su nombre, así que la
 * línea se coloca midiendo el que toca: se mueve y se estira hasta él.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const place = () => {
      const tab = el.querySelector<HTMLElement>('[aria-selected="true"]');
      if (tab && line.current) line.current.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth})`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);

  const go = (id: T) => {
    if (id === value) return;
    haptic(8);
    onChange(id);
  };

  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className={cx('relative flex justify-between border-b border-line', className)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        const next = step && items[items.findIndex((x) => x.id === value) + step];
        if (!next) return;
        e.preventDefault();
        go(next.id);
        row.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
      }}
    >
      {items.map((x) => {
        const active = x.id === value;
        return (
          <button
            key={x.id}
            type="button"
            role="tab"
            data-tab={x.id}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => go(x.id)}
            className={cx(
              'h-11 px-1 text-body font-semibold transition-colors duration-pop',
              active ? 'text-ink' : 'text-ink-faint hover:text-ink-muted',
            )}
          >
            {x.label}
          </button>
        );
      })}
      <span ref={line} aria-hidden className="glide absolute -bottom-px left-0 h-0.5 w-px origin-left bg-accent" />
    </div>
  );
}

/** Pastillas que se desplazan en horizontal, para listas que no caben en fila. */
export function Chips<T extends string>({
  items,
  value,
  onPick,
  label,
  className,
}: {
  items: readonly { id: T; label: string }[];
  value: T | null;
  onPick: (id: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx('no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5', className)}>
      {items.map((x) => {
        const active = x.id === value;
        return (
          <button
            key={x.id}
            type="button"
            onClick={() => {
              haptic(8);
              onPick(x.id);
            }}
            aria-pressed={active}
            className={cx(
              'pressable h-9 shrink-0 rounded-full px-3.5 text-caption font-medium',
              active ? 'bg-accent text-paper' : 'bg-sunken text-ink-muted hover:text-ink',
            )}
          >
            {x.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        haptic(8);
        onChange(!on);
      }}
      className={cx(
        'relative h-8 w-[3.25rem] shrink-0 rounded-full transition-colors duration-pop',
        on ? 'bg-accent' : 'bg-line-strong',
      )}
    >
      <span
        className="glide absolute left-1 top-1 h-6 w-6 rounded-full bg-paper shadow-thumb"
        style={{ transform: on ? 'translateX(1.25rem)' : 'none', transitionDuration: '180ms' }}
      />
    </button>
  );
}

/** Una cifra que se sube y se baja de uno en uno. */
export function Stepper({
  value,
  label,
  onDown,
  onUp,
  downDisabled,
  upDisabled,
  className,
}: {
  value: ReactNode;
  /** Qué se cambia, en minúscula: «series de Remo en T». */
  label: string;
  onDown: () => void;
  onUp: () => void;
  downDisabled?: boolean;
  upDisabled?: boolean;
  className?: string;
}) {
  const side = (icon: IconName, verb: string, run: () => void, disabled?: boolean) => (
    <button
      type="button"
      aria-label={`${verb} ${label}`}
      disabled={disabled}
      onClick={() => {
        haptic(8);
        run();
      }}
      className="grid h-full w-10 place-items-center text-ink-muted transition-colors duration-press active:bg-line disabled:opacity-30"
    >
      <Icon name={icon} className="h-3.5 w-3.5" />
    </button>
  );
  return (
    <div className={cx('inline-flex h-10 shrink-0 items-center overflow-hidden rounded-lg bg-sunken', className)}>
      {side('menos', 'Bajar', onDown, downDisabled)}
      <span aria-live="polite" className="tnum min-w-[2rem] text-center text-body font-semibold text-ink">
        {value}
      </span>
      {side('mas', 'Subir', onUp, upDisabled)}
    </div>
  );
}

/** Interruptor con forma de pastilla, para opciones que se tocan sobre la
 *  marcha y no merecen una fila entera. */
export function ToggleChip({
  on,
  onChange,
  icon,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        haptic(8);
        onChange(!on);
      }}
      className={cx(
        'pressable inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-caption font-medium',
        on ? 'bg-accent-wash text-accent-deep' : 'bg-sunken text-ink-muted hover:text-ink',
      )}
    >
      <Icon name={on ? 'hecho' : (icon ?? 'mas')} className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

/** Fila con un interruptor al lado de lo que cambia. */
export function SwitchRow({
  title,
  hint,
  on,
  onChange,
}: {
  title: string;
  hint?: ReactNode;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-ink">{title}</p>
        {hint && <p className="mt-0.5 text-caption text-ink-muted">{hint}</p>}
      </div>
      <Switch on={on} onChange={onChange} label={title} />
    </div>
  );
}

/** Fila que hace algo al tocarla. */
export function ActionRow({
  icon,
  title,
  hint,
  onClick,
  tone = 'default',
  trailing,
  disabled,
}: {
  icon?: IconName;
  title: string;
  hint?: ReactNode;
  onClick: () => void;
  tone?: 'default' | 'bad';
  trailing?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="pressable -mx-2 flex min-h-[3rem] w-[calc(100%+1rem)] items-center gap-3.5 rounded-lg px-2 py-2.5 text-left hover:bg-sunken active:bg-sunken disabled:pointer-events-none disabled:opacity-40"
    >
      {icon && <Icon name={icon} className={cx('h-5 w-5', tone === 'bad' ? 'text-bad-ink' : 'text-ink-muted')} />}
      <span className="min-w-0 flex-1">
        <span className={cx('block text-body font-medium', tone === 'bad' ? 'text-bad-ink' : 'text-ink')}>{title}</span>
        {hint && <span className="mt-0.5 block text-caption text-ink-muted">{hint}</span>}
      </span>
      {trailing}
    </button>
  );
}

/* ── Escala de 1 a 5 ─────────────────────────────────────────────────────── */

/**
 * Cinco barras que crecen en lugar de cinco caras: una escala ordinal se
 * entiende mejor si el propio dibujo tiene orden.
 */
export function Scale({
  options,
  value,
  onChange,
}: {
  options: readonly { value: number; label: string }[];
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1.5">
      {options.map((o, i) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              haptic(8);
              onChange(o.value);
            }}
            aria-pressed={active}
            className={cx(
              'pressable flex flex-col items-center gap-2 rounded-lg px-1 py-3',
              active ? 'bg-accent text-paper' : 'bg-sunken text-ink-muted hover:text-ink',
            )}
          >
            <span className="flex h-5 items-end gap-[2px]" aria-hidden>
              {Array.from({ length: 5 }, (_, bar) => (
                <span
                  key={bar}
                  className={cx('w-[3px] rounded-[1px] bg-current', bar > i && 'opacity-25')}
                  style={{ height: `${28 + bar * 18}%` }}
                />
              ))}
            </span>
            <span className="text-micro font-medium">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** La misma escala en pequeño y de solo lectura, para las listas. */
export function ScaleDots({ value, className }: { value: number; className?: string }) {
  return (
    <span role="img" aria-label={`Sensación ${value} de 5`} className={cx('inline-flex items-end gap-[2px]', className)}>
      {Array.from({ length: 5 }, (_, i) => (
        <span
          key={i}
          className={cx('w-[2px] rounded-[1px]', i < value ? 'bg-accent' : 'bg-line-strong')}
          style={{ height: `${5 + i * 2}px` }}
        />
      ))}
    </span>
  );
}
