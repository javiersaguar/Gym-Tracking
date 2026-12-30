import { useEffect, useRef } from 'react';
import { cx } from '../lib/cx';
import { clock } from '../lib/format';
import { onSecond } from '../lib/ticker';

/**
 * Segundero que se pinta solo.
 *
 * Escribe directamente en su nodo una vez por segundo, sin pasar por React: lo
 * único que se redibuja son esos cuatro caracteres y no la pantalla entera.
 */
export function Clock({ from, className }: { from: number; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (now: number) => {
      if (el.current) el.current.textContent = clock(Math.floor(Math.max(0, now - from) / 1000));
    };
    paint(Date.now());
    return onSecond(paint);
  }, [from]);
  return <span ref={el} role="timer" className={cx('tnum', className)} />;
}

const R = 17;
const TURN = 2 * Math.PI * R;

/**
 * Una vuelta por minuto y los minutos dentro. No marca el progreso hacia
 * ninguna meta: en un gimnasio lleno el descanso lo decide la cola de la
 * prensa, y esto solo da la escala de un vistazo.
 */
export function RestDial({ from }: { from: number }) {
  const arc = useRef<SVGCircleElement>(null);
  const minutes = useRef<SVGTextElement>(null);
  useEffect(() => {
    const paint = (now: number) => {
      const s = Math.floor(Math.max(0, now - from) / 1000);
      arc.current?.setAttribute('stroke-dashoffset', String(TURN * (1 - (s % 60) / 60)));
      if (minutes.current) minutes.current.textContent = s >= 60 ? `${Math.floor(s / 60)}′` : '';
    };
    paint(Date.now());
    return onSecond(paint);
  }, [from]);
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" className="shrink-0" aria-hidden>
      <g fill="none" strokeWidth="3" transform="rotate(-90 20 20)">
        <circle cx="20" cy="20" r={R} className="stroke-line" />
        <circle ref={arc} cx="20" cy="20" r={R} strokeDasharray={TURN} strokeLinecap="round" className="stroke-accent" />
      </g>
      <text
        ref={minutes}
        x="20"
        y="20.5"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-accent-deep text-[11px] font-semibold"
      />
    </svg>
  );
}
