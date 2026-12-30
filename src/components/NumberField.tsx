import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cx } from '../lib/cx';
import { haptic } from '../lib/hooks';
import { Icon } from './icons';

/**
 * Entrada numérica con pulsadores.
 *
 * En un gimnasio se teclea con una mano, con el pulgar sudado y sin gafas. De
 * ahí las decisiones de este componente:
 *
 *  1. Los pulsadores son la vía rápida y el número también es un campo: si
 *     hay que meter 47,5 de golpe, se toca la cifra y se escribe.
 *  2. Mantener pulsado repite y acelera. Subir de 20 a 60 kg no puede ser
 *     dieciséis toques.
 *  3. Mientras se escribe manda el texto, no el número. Si el estado se
 *     impusiera en cada tecla, borrar el «4» de «40» reescribiría un «0» y
 *     sería imposible escribir «5».
 *  4. Vacío enseña lo que se va a apuntar si no tocas nada, y los pulsadores
 *     parten de ahí: subir 2,5 kg respecto al ciclo anterior es un toque.
 */
export function NumberField({
  value,
  ghost,
  onChange,
  step = 1,
  adjust,
  min = 0,
  max = 999,
  decimals = 1,
  label,
  noun,
  context,
  tight,
}: {
  value: number;
  /** Lo que se propone mientras está vacío. */
  ghost?: number | null;
  onChange: (v: number) => void;
  step?: number;
  adjust?: (current: number, direction: 1 | -1) => number;
  min?: number;
  max?: number;
  decimals?: number;
  /** Lo que se lee encima de la cifra: «Kilos», «Der., reps». */
  label: string;
  /** El nombre del dato en minúscula: «peso», «repeticiones». */
  noun: string;
  /** A qué pertenece: «la serie 1». Sin él, doce botones «Añadir peso» son
   *  indistinguibles para un lector de pantalla. */
  context: string;
  /** Pulsadores más estrechos, para cuando comparten fila con otro campo. */
  tight?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const hold = useRef<{ timeout?: ReturnType<typeof setTimeout>; interval?: ReturnType<typeof setInterval> }>({});
  const repeated = useRef(false);

  /* La repetición al mantener pulsado corre fuera del ciclo de render, así que
     necesita el valor vivo: con el de la clausura sumaría siempre sobre el
     mismo número y el peso se quedaría clavado en el segundo paso. */
  const latest = useRef(value);
  latest.current = value > 0 ? value : (ghost ?? 0);

  const clamp = (n: number) => Math.min(max, Math.max(min, Number(n.toFixed(decimals))));
  const written = (n: number) => String(Number(n.toFixed(decimals))).replace('.', ',');

  const bump = (dir: 1 | -1) => {
    haptic(8);
    const next = clamp(adjust ? adjust(latest.current, dir) : latest.current + dir * step);
    latest.current = next;
    onChange(next);
  };

  const stopHold = () => {
    if (hold.current.timeout) clearTimeout(hold.current.timeout);
    if (hold.current.interval) clearInterval(hold.current.interval);
    hold.current = {};
  };

  /* 380 ms de espera para no dispararlo en un toque normal, y luego una
     repetición que acelera a los doce pasos. */
  const startHold = (dir: 1 | -1) => {
    stopHold();
    repeated.current = false;
    hold.current.timeout = setTimeout(() => {
      let ticks = 0;
      const fire = () => {
        ticks += 1;
        repeated.current = true;
        bump(dir);
        if (ticks === 12 && hold.current.interval) {
          clearInterval(hold.current.interval);
          hold.current.interval = setInterval(fire, 55);
        }
      };
      hold.current.interval = setInterval(fire, 110);
    }, 380);
  };

  useEffect(() => stopHold, []);

  const commit = (raw: string) => {
    setDraft(null);
    const n = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || Number.isNaN(n)) return;
    onChange(clamp(n));
  };

  const shown = draft ?? (value > 0 ? written(value) : '');
  const pusher = (dir: 1 | -1, verb: string, icon: ReactNode) => (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`${verb} ${noun} a ${context}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        /* Con captura, mantener pulsado sigue contando aunque el dedo se salga
           del botón, que es lo que pasa siempre al pulsar deprisa. */
        e.currentTarget.setPointerCapture(e.pointerId);
        startHold(dir);
      }}
      onPointerUp={() => {
        /* El número cambia al levantar el dedo. Si cambiara al apoyarlo, cada
           vez que empiezas a desplazarte desde aquí se movería el peso solo:
           en ese caso el navegador cancela el gesto y no llega nada. */
        if (hold.current.timeout && !repeated.current) bump(dir);
        stopHold();
      }}
      onPointerCancel={stopHold}
      onLostPointerCapture={stopHold}
      onContextMenu={(e) => e.preventDefault()}
      className={cx(
        'grid shrink-0 place-items-center pt-3 text-ink-muted transition-colors duration-press active:bg-line',
        tight ? 'w-9' : 'w-11',
      )}
    >
      {icon}
    </button>
  );

  return (
    <div className="relative flex h-[3.75rem] min-w-0 items-stretch overflow-hidden rounded-lg bg-sunken focus-within:ring-2 focus-within:ring-accent">
      <span aria-hidden className="pointer-events-none absolute inset-x-1 top-[7px] truncate text-center text-micro text-ink-muted">
        {label}
      </span>
      {pusher(-1, 'Quitar', <Icon name="menos" className="h-3.5 w-3.5" />)}
      <input
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={`${noun[0]?.toUpperCase()}${noun.slice(1)} de ${context}`}
        value={shown}
        placeholder={ghost ? written(ghost) : '0'}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, ''))}
        onFocus={(e) => {
          setDraft(shown);
          /* Lo normal es sustituir el número entero, no editar un dígito. */
          requestAnimationFrame(() => e.target.select());
        }}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setDraft(null);
            bump(e.key === 'ArrowUp' ? 1 : -1);
          }
        }}
        className={cx(
          'tnum w-0 min-w-0 flex-1 bg-transparent pt-4 text-center font-semibold text-ink outline-none',
          'placeholder:font-medium placeholder:text-ink-faint',
          shown.length > 4 || (!shown && ghost && written(ghost).length > 4) ? 'text-title' : 'text-figure',
        )}
      />
      {pusher(1, 'Añadir', <Icon name="mas" className="h-3.5 w-3.5" />)}
    </div>
  );
}
