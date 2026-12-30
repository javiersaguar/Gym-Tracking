import { useLayoutEffect, useRef, type PointerEvent, type ReactNode, type RefCallback, useCallback, useMemo, useState } from 'react';
import { shortDate } from '../lib/format';
import { cx } from './ui';

/* ────────────────────────────────────────────────────────────────────────────
 * Reglas de los gráficos de esta app
 *
 * Un solo tono. Los grupos musculares son categorías nominales: darle un color
 * a cada uno gastaría el canal de identidad en repetir lo que ya dice la
 * longitud de la barra, y once colores no se distinguirían igualmente. La
 * identidad la lleva la etiqueta, que está siempre escrita al lado.
 *
 * Verde, ámbar y rojo quedan reservados para estado y nunca aparecen como
 * «serie 2». Cuando se usan, van con texto.
 *
 * Un eje, nunca dos escalas. Las barras salen de cero; las líneas no, y por eso
 * no llevan relleno debajo. Rejilla discreta y pocas cifras: el resto se lee
 * pasando el dedo.
 *
 * La rampa (`viz-1` a `viz-5`) está comprobada en claro y en oscuro: un tono,
 * luminosidad ordenada y contraste con el fondo.
 * ──────────────────────────────────────────────────────────────────────── */

/** Ancho real del hueco. Los gráficos se dibujan en píxeles y no en un lienzo
 *  estirado, para que un trazo de 2 px sean 2 px en cualquier móvil. */
function useWidth(): [RefCallback<HTMLDivElement>, number] {
  const [width, setWidth] = useState(0);
  /* Como función y no como efecto al montar: el hueco puede aparecer después,
     al pasar de un ejercicio sin datos a otro que sí tiene. */
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    setWidth(el.clientWidth);
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

/** Leer un punto pasando el dedo o el ratón, y con las flechas del teclado. */
function useScrub(xs: number[]) {
  const [at, setAt] = useState<number | null>(null);
  const pick = (e: PointerEvent<HTMLElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (const [i, x] of xs.entries()) if (Math.abs(x - px) < Math.abs((xs[best] as number) - px)) best = i;
    setAt(best);
  };
  return {
    at: at != null && at < xs.length ? at : null,
    bind: {
      tabIndex: 0,
      onPointerDown: pick,
      onPointerMove: (e: PointerEvent<HTMLElement>) => (e.pointerType === 'mouse' || e.buttons > 0) && pick(e),
      onPointerLeave: (e: PointerEvent<HTMLElement>) => e.pointerType === 'mouse' && setAt(null),
      onBlur: () => setAt(null),
      onKeyDown: (e: React.KeyboardEvent) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        setAt((i) => Math.max(0, Math.min(xs.length - 1, (i ?? xs.length) + step)));
      },
    },
  };
}

type Mark = { v: number; text: string };

/**
 * Marcas redondas que cubren un rango, alrededor de tres: 40, 45, 50. Cada una
 * se tiene que escribir distinta: con los kilos sin decimales, 20 y 20,5
 * saldrían las dos como «20 kg».
 */
function ticks(lo: number, hi: number, label: (v: number) => string): Mark[] {
  const mag = 10 ** Math.floor(Math.log10((hi - lo || 1) / 3));
  let best: Mark[] = [];
  for (const step of [0.1, 1, 10, 100].flatMap((k) => [1, 2, 2.5, 5].map((m) => m * k * mag))) {
    const from = Math.ceil(lo / step) * step;
    if (label(from) === label(from + step * 0.6)) continue;
    const marks: Mark[] = [];
    for (let v = from; v <= hi + step * 1e-6; v += step) marks.push({ v, text: label(Number(v.toPrecision(12))) });
    if (!best.length || Math.abs(marks.length - 3) <= Math.abs(best.length - 3)) best = marks;
  }
  return best;
}

/** Sitio a la izquierda para esas etiquetas. Escritas encima del dibujo, la
 *  línea les pasa por delante. */
const gutterFor = (marks: Mark[]) => Math.max(0, ...marks.map((m) => m.text.length)) * 6 + 10;

/** El dato que se está leyendo, encima de su marca y sin salirse del gráfico. */
function Tip({ x, y = 0, width, children }: { x: number; y?: number; width: number; children: ReactNode }) {
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = tip.current;
    if (!el) return;
    const left = Math.max(0, Math.min(x - el.offsetWidth / 2, width - el.offsetWidth));
    el.style.transform = `translate(${left}px, ${Math.max(0, y - 34)}px)`;
  }, [x, y, width, children]);
  return (
    <div
      ref={tip}
      role="status"
      className="tnum pointer-events-none absolute left-0 top-0 flex max-w-full flex-wrap gap-x-1.5 rounded-sm bg-ink px-2 py-1 text-micro font-medium text-paper"
    >
      {children}
    </div>
  );
}

function NoData({ children }: { children: ReactNode }) {
  return <p className="py-6 text-caption text-ink-muted">{children}</p>;
}

/* ── Barras horizontales ─────────────────────────────────────────────────── */

export type BarDatum = {
  key: string;
  label: string;
  value: number;
  /** Cifra exacta, escrita al final de la fila. */
  display: ReactNode;
  /** Franja de referencia, en las mismas unidades. */
  band?: [number, number];
  /** Nota corta bajo la barra. */
  note?: ReactNode;
  /** El color que tiene en el cuerpo, para casar la fila con el mapa. */
  swatch?: string;
  /** Señalado también en el mapa. */
  on?: boolean;
  onClick?: () => void;
};

/**
 * Es a la vez el gráfico y su tabla: cada fila lleva su nombre y su cifra, así
 * que se lee igual sin distinguir colores.
 */
export function BarList({
  data,
  max,
  bandLabel,
  empty,
  zeros,
}: {
  data: BarDatum[];
  max?: number;
  bandLabel?: string;
  empty?: string;
  /** Deja también las filas a cero, donde el hueco es justo lo que se busca. */
  zeros?: boolean;
}) {
  const visible = data.filter((d) => d.value > 0 || d.band || zeros);
  if (!visible.length) return <NoData>{empty ?? 'Todavía no hay datos.'}</NoData>;
  const top = max ?? Math.max(...visible.map((d) => Math.max(d.value, d.band?.[1] ?? 0)), 1e-6);
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / top) * 100))}%`;

  return (
    <div>
      {bandLabel && (
        <p className="mb-3 flex items-center gap-2 text-micro text-ink-muted">
          <span className="h-3 w-5 rounded-[3px] bg-accent/15" />
          {bandLabel}
        </p>
      )}
      <ul className="grid grid-cols-1 gap-3.5">
        {visible.map((d, i) => {
          const row = (
            <>
              <span className="mb-1.5 flex items-baseline justify-between gap-3 text-caption">
                <span className={cx('min-w-0 text-ink', d.on && 'font-semibold')}>
                  {d.swatch && <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: d.swatch }} />}
                  {d.label}
                </span>
                <span className="tnum shrink-0 font-semibold text-ink">{d.display}</span>
              </span>
              <span className="relative block h-3">
                {d.band && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 rounded-[3px] bg-accent/15"
                    style={{ left: pct(d.band[0]), width: `calc(${pct(d.band[1])} - ${pct(d.band[0])})` }}
                  />
                )}
                <span
                  aria-hidden
                  className="grow absolute left-0 top-1/2 -mt-1 h-2 min-w-[2px] rounded-r-[4px] bg-accent"
                  style={{ width: pct(d.value), '--i': Math.min(i, 8) } as React.CSSProperties}
                />
              </span>
              {d.note && <span className="mt-1 block text-micro text-ink-muted">{d.note}</span>}
            </>
          );
          return (
            <li key={d.key}>
              {d.onClick ? (
                <button type="button" onClick={d.onClick} aria-pressed={d.on} className="pressable block w-full text-left">
                  {row}
                </button>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Barras a los dos lados de cero ──────────────────────────────────────── */

export type ChangeDatum = { key: string; label: string; value: number; display: ReactNode; note?: ReactNode; onClick?: () => void };

/**
 * Subidas a la derecha y bajadas a la izquierda. El signo lo dicen el lado y el
 * texto; el color solo destaca lo que ha subido.
 *
 * Con `noise`, la franja del centro marca lo que cambia solo de un día a otro:
 * una barra que no sale de ahí todavía no dice nada. Con `even`, los dos lados
 * valen lo mismo y ninguno se destaca: izquierda y derecha, no mejor y peor.
 */
export function ChangeList({ data, limit, noise, even }: { data: ChangeDatum[]; limit?: number; noise?: number; even?: boolean }) {
  if (!data.length) return <NoData>Todavía no hay dos ciclos que comparar.</NoData>;
  const top = limit ?? Math.max(...data.map((d) => Math.abs(d.value)), (noise ?? 0) * 1.5, 1e-6);
  return (
    <ul className="grid grid-cols-1 gap-3">
      {data.map((d, i) => {
        const w = `${Math.min(50, (Math.abs(d.value) / top) * 50)}%`;
        const up = d.value >= 0;
        const row = (
          <>
            <span className="mb-1.5 flex items-baseline justify-between gap-3 text-caption">
              <span className="text-ink">{d.label}</span>
              <span className={cx('tnum shrink-0 font-semibold', even ? 'text-ink' : up && d.value ? 'text-accent-deep' : 'text-ink-muted')}>
                {d.display}
              </span>
            </span>
            <span className="relative block h-2">
              {noise != null && (
                <span
                  aria-hidden
                  className="absolute inset-y-[-3px] rounded-[3px] bg-accent/15"
                  style={{ left: `${50 - (noise / top) * 50}%`, width: `${(noise / top) * 100}%` }}
                />
              )}
              <span aria-hidden className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" />
              <span
                aria-hidden
                className={cx(
                  'grow absolute inset-y-0',
                  up ? 'left-1/2 rounded-r-[4px]' : 'right-1/2 rounded-l-[4px]',
                  up || even ? 'bg-accent' : 'bg-ink-faint',
                )}
                style={{ width: w, transformOrigin: up ? 'left' : 'right', '--i': Math.min(i, 8) } as React.CSSProperties}
              />
            </span>
            {d.note && <span className="mt-1.5 block text-micro text-ink-muted">{d.note}</span>}
          </>
        );
        return (
          <li key={d.key}>
            {d.onClick ? (
              <button type="button" onClick={d.onClick} className="pressable block w-full text-left">
                {row}
              </button>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ── Evolución ───────────────────────────────────────────────────────────── */

export type LinePoint = { at: number; value: number };

/**
 * Una línea en el tiempo de verdad: dos semanas sin entrenar se ven como dos
 * semanas, no como un paso más. Sin leyenda, porque el título dice qué es.
 */
export function TrendLine({
  points,
  format,
  height = 168,
  empty = 'Hacen falta al menos dos entrenos para dibujar la evolución.',
}: {
  points: LinePoint[];
  format: (v: number) => string;
  height?: number;
  empty?: string;
}) {
  const [box, width] = useWidth();
  const plot = (() => {
    if (points.length < 2 || !width) return null;
    const values = points.map((p) => p.value);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    /* Aire arriba y abajo: pegada al borde, una subida del 2 % parece que se
       sale del gráfico. Y nunca menos de un 6 % de recorrido en total. */
    const pad = Math.max((hi - lo) * 0.18, hi * 0.03, 1e-6);
    lo -= pad;
    hi += pad;
    const [t0, t1] = [points[0]!.at, points[points.length - 1]!.at];
    const marks = ticks(lo, hi, format);
    const gutter = gutterFor(marks);
    const left = gutter + 6;
    const right = width - 8;
    const top = 30;
    const bottom = height - 22;
    const x = (t: number, i: number) =>
      left + (t1 > t0 ? (t - t0) / (t1 - t0) : i / (points.length - 1)) * (right - left);
    const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    const xs = points.map((p, i) => x(p.at, i));
    const ys = values.map(y);
    return {
      xs,
      ys,
      top,
      bottom,
      left,
      right,
      gutter,
      line: xs.map((px, i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${ys[i]!.toFixed(1)}`).join(''),
      grid: marks.map((m) => ({ ...m, y: y(m.v) })),
      peak: values.lastIndexOf(Math.max(...values)),
    };
  })();
  const { at, bind } = useScrub(plot?.xs ?? []);

  if (points.length < 2) return <NoData>{empty}</NoData>;
  const first = points[0]!;
  const last = points.length - 1;
  const shown = at ?? last;

  return (
    <div
      ref={box}
      className="relative touch-pan-y select-none rounded-sm"
      style={{ height }}
      role="img"
      aria-label={`${points.length} entrenos, de ${format(first.value)} a ${format(points[last]!.value)}`}
      {...bind}
    >
      {plot && (
        <>
          <svg width={width} height={height} className="reveal block" aria-hidden>
            {plot.grid.map((g) => (
              <g key={g.v}>
                <line x1={plot.gutter} x2={width} y1={g.y} y2={g.y} className="stroke-line-soft" />
                <text x={0} y={g.y} dy="0.33em" className="tnum fill-ink-faint text-[11px]">
                  {g.text}
                </text>
              </g>
            ))}
            {at != null && (
              <line x1={plot.xs[at]} x2={plot.xs[at]} y1={plot.top} y2={plot.bottom} className="stroke-line-strong" />
            )}
            <path d={plot.line} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-accent" />
            {/* El máximo va marcado aunque no sea el último: es el listón. */}
            {plot.peak !== shown && (
              <circle cx={plot.xs[plot.peak]} cy={plot.ys[plot.peak]} r="4" strokeWidth="2" className="fill-paper stroke-accent" />
            )}
            <circle cx={plot.xs[shown]} cy={plot.ys[shown]} r="5" strokeWidth="2" className="fill-accent stroke-paper" />
            <text x={plot.left} y={height - 5} className="fill-ink-faint text-[11px]">
              {shortDate(first.at)}
            </text>
            <text x={width} y={height - 5} textAnchor="end" className="fill-ink-faint text-[11px]">
              {shortDate(points[last]!.at)}
            </text>
          </svg>
          <Tip x={plot.xs[shown]!} y={plot.ys[shown]!} width={width}>
            {format(points[shown]!.value)}
            {at != null && <span className="opacity-70">{shortDate(points[shown]!.at)}</span>}
          </Tip>
        </>
      )}
    </div>
  );
}

/** Miniatura para listas: solo la forma. La cifra va escrita al lado. */
export function Spark({ points, className }: { points: number[]; className?: string }) {
  if (points.length < 2) return null;
  const W = 72;
  const H = 24;
  const lo = Math.min(...points);
  const span = Math.max(...points) - lo || 1;
  const xy = points.map((v, i): [number, number] => [
    (i / (points.length - 1)) * (W - 8) + 3,
    points.every((p) => p === lo) ? H / 2 : H - 4 - ((v - lo) / span) * (H - 8),
  ]);
  const end = xy[xy.length - 1]!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={cx('shrink-0', className)} aria-hidden>
      <polyline
        points={xy.map((p) => p.map((n) => n.toFixed(1)).join()).join(' ')}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-viz-2"
      />
      <circle cx={end[0]} cy={end[1]} r="3" className="fill-accent" />
    </svg>
  );
}

/* ── Columnas ────────────────────────────────────────────────────────────── */

export type ColumnDatum = { key: string | number; value: number; label: string; soft?: boolean };

/** Una columna por semana o por entreno. La última está señalada, y al pasar el
 *  dedo se lee cualquiera. */
export function Columns({
  data,
  format,
  height = 140,
  reference,
  ends,
}: {
  data: ColumnDatum[];
  format: (v: number) => string;
  height?: number;
  /** Línea horizontal con su nombre: la media, un objetivo. */
  reference?: { value: number; label: string };
  /** Lo que se lee bajo la primera y la última. */
  ends?: [string, string];
}) {
  const [box, width] = useWidth();
  const top = 32;
  const bottom = height - (ends || reference ? 20 : 2);
  const max = Math.max(...data.map((d) => d.value), reference?.value ?? 0, 1e-6);
  const slot = data.length ? width / data.length : 0;
  const bar = Math.min(28, slot * 0.8, Math.max(3, slot - 2));
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const xs = data.map((_, i) => slot * (i + 0.5));
  const { at, bind } = useScrub(xs);
  if (!data.length) return <NoData>Todavía no hay datos.</NoData>;
  const shown = at ?? data.length - 1;
  const focus = data[shown]!;

  return (
    <div
      ref={box}
      className="relative touch-pan-y select-none rounded-sm"
      style={{ height }}
      role="img"
      aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join('; ')}
      {...bind}
    >
      {width > 0 && (
        <>
          {data.map((d, i) => (
            <span
              key={d.key}
              aria-hidden
              className={cx('rise absolute rounded-t-[4px]', i === shown ? 'bg-accent' : d.soft ? 'bg-viz-1' : 'bg-viz-2')}
              style={
                {
                  left: xs[i]! - bar / 2,
                  width: bar,
                  top: y(d.value),
                  height: d.value > 0 ? Math.max(2, bottom - y(d.value)) : 0,
                  '--i': Math.min(i, 8),
                } as React.CSSProperties
              }
            />
          ))}
          <span aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ top: bottom }} />
          {reference && (
            <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-ink-faint" style={{ top: y(reference.value) }} />
          )}
          {(ends || reference) && (
            <span className="absolute inset-x-0 bottom-0 flex justify-between gap-3 text-[11px] leading-none text-ink-faint">
              {ends && <span>{ends[0]}</span>}
              {reference && (
                <span className="tnum flex items-center gap-1.5">
                  <span aria-hidden className="w-4 border-t border-dashed border-ink-faint" />
                  {reference.label}
                </span>
              )}
              {ends && <span>{ends[1]}</span>}
            </span>
          )}
          {/* Arriba del todo y no pegado a su barra: ahí taparía las de al lado. */}
          <Tip x={xs[shown]!} width={width}>
            {format(focus.value)}
            <span className="opacity-70">{focus.label}</span>
          </Tip>
        </>
      )}
    </div>
  );
}

/* ── Nube de puntos ──────────────────────────────────────────────────────── */

export type Dot = { x: number; y: number; text: string };

/**
 * Tus series como puntos y el modelo como una línea a trazos, para poder
 * fiarse o no de la fórmula: si los puntos caen siempre por encima o por
 * debajo, la curva no te describe.
 */
export function Scatter({
  dots,
  curve,
  xMax,
  xStep,
  yRange,
  xLabel,
  yLabel,
  height = 200,
}: {
  dots: Dot[];
  curve: (x: number) => number;
  xMax: number;
  /** Cada cuánto va una marca: en segundos, lo redondo no es 200 sino 120. */
  xStep: number;
  yRange: [number, number];
  xLabel: (x: number) => string;
  yLabel: (y: number) => string;
  height?: number;
}) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const top = 28;
  const bottom = height - 22;
  const marks = ticks(yRange[0], yRange[1], yLabel);
  const gutter = gutterFor(marks);
  /* A la derecha cabe media etiqueta: la última marca cae en el borde. */
  const right = xLabel(xMax).length * 3.5 + 2;
  const span = Math.max(0, width - gutter - 6 - right);
  const px = (x: number) => gutter + 6 + (x / xMax) * span;
  const step = xStep * Math.max(1, Math.ceil((xMax / xStep) * 44 / Math.max(1, span)));
  const py = (y: number) => bottom - ((y - yRange[0]) / (yRange[1] - yRange[0])) * (bottom - top);
  const path = Array.from({ length: 49 }, (_, i) => {
    const x = (i / 48) * xMax;
    return `${i ? 'L' : 'M'}${px(x).toFixed(1)},${py(curve(x)).toFixed(1)}`;
  }).join('');
  const focus = at != null ? dots[at] : null;

  /* El punto más cercano al dedo, no el que se acierte: miden 8 px. */
  const pick = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
    let best = -1;
    let near = 40 ** 2;
    for (const [i, d] of dots.entries()) {
      const dist = (px(d.x) - mx) ** 2 + (py(d.y) - my) ** 2;
      if (dist < near) [best, near] = [i, dist];
    }
    setAt(best < 0 ? null : best);
  };

  return (
    <div
      ref={box}
      className="relative touch-pan-y select-none"
      style={{ height }}
      role="img"
      aria-label={`${dots.length} series frente a la curva del modelo`}
      tabIndex={0}
      onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : -1;
        setAt((i) => Math.max(0, Math.min(dots.length - 1, (i ?? -1) + step)));
      }}
      onPointerDown={pick}
      onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && pick(e)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
    >
      {width > 0 && (
        <>
          <svg width={width} height={height} className="reveal block" aria-hidden>
            {marks.map(({ v, text }) => (
              <g key={v}>
                <line x1={gutter} x2={width} y1={py(v)} y2={py(v)} className="stroke-line-soft" />
                <text x={0} y={py(v)} dy="0.33em" className="tnum fill-ink-faint text-[11px]">
                  {text}
                </text>
              </g>
            ))}
            {Array.from({ length: Math.floor(xMax / step) + 1 }, (_, i) => i * step).map((v) => (
              <text
                key={v}
                x={px(v)}
                y={height - 5}
                textAnchor="middle"
                className="tnum fill-ink-faint text-[11px]"
              >
                {xLabel(v)}
              </text>
            ))}
            {dots.map((d, i) => (
              <circle key={i} cx={px(d.x)} cy={py(d.y)} r="4" strokeWidth="1.5" className="fill-viz-3 stroke-paper" />
            ))}
            <path d={path} fill="none" strokeWidth="2" strokeDasharray="5 4" className="stroke-ink-faint" />
            {focus && <circle cx={px(focus.x)} cy={py(focus.y)} r="6" strokeWidth="2" className="fill-accent stroke-paper" />}
          </svg>
          {focus && (
            <Tip x={px(focus.x)} y={py(focus.y)} width={width}>
              {focus.text}
            </Tip>
          )}
        </>
      )}
    </div>
  );
}

/* ── Calendario de constancia ────────────────────────────────────────────── */

const LEVELS = ['bg-line-soft', 'bg-viz-1', 'bg-viz-2', 'bg-viz-3', 'bg-viz-5'] as const;
const WEEKDAYS = ['L', '', 'X', '', 'V', '', 'D'];

/** Las últimas semanas, un cuadro por día. Aquí el color es cantidad: más
 *  tonelaje, más intenso. */
export function ConsistencyGrid({
  days,
  weeks = 12,
  format,
}: {
  /** Tonelaje por día, con la medianoche local como clave. */
  days: Map<number, number>;
  weeks?: number;
  format: (v: number) => string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const { cells, months, today } = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    /* Empieza en lunes, para que cada columna sea una semana de verdad. */
    const start = new Date(now);
    start.setDate(start.getDate() - ((now.getDay() + 6) % 7) - (weeks - 1) * 7);
    const values = [...days.values()].filter((v) => v > 0).sort((a, b) => a - b);
    /* Un solo entreno enorme no debe dejar pálidos a todos los demás. */
    const full = values[Math.floor(values.length * 0.9)] ?? 1;
    const out: { at: number; value: number; level: number }[] = [];
    const names: { col: number; text: string }[] = [];
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const value = days.get(d.getTime()) ?? 0;
      out.push({ at: d.getTime(), value, level: value > 0 ? Math.min(4, Math.ceil((value / full) * 4)) : 0 });
      if ((d.getDate() === 1 || i === 0) && d <= now) {
        const col = Math.floor(i / 7) + 1;
        const text = d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
        const before = names[names.length - 1];
        if (before && col - before.col < 2) names.pop();
        names.push({ col, text });
      }
    }
    return { cells: out, months: names, today: now.getTime() };
  }, [days, weeks]);
  const focus = cells.find((c) => c.at === picked);

  return (
    <div>
      <div className="grid grid-cols-[0.875rem_1fr] gap-x-1.5 text-[11px] text-ink-faint">
        <span />
        <div className="grid pb-1" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} aria-hidden>
          {months.map((m) => (
            <span key={m.col} className="whitespace-nowrap" style={{ gridColumnStart: m.col, gridRow: 1 }}>
              {m.text}
            </span>
          ))}
        </div>
        <div className="grid grid-rows-7 gap-[3px]" aria-hidden>
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="flex items-center leading-none">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {cells.map((c) => (
            <button
              key={c.at}
              type="button"
              tabIndex={-1}
              disabled={c.at > today}
              aria-label={`${shortDate(c.at)}: ${c.value > 0 ? format(c.value) : 'sin entreno'}`}
              onClick={() => setPicked(c.at === picked ? null : c.at)}
              className={cx(
                'aspect-square rounded-[3px]',
                LEVELS[c.level],
                c.at > today && 'opacity-30',
                (c.at === picked || (picked == null && c.at === today)) && 'ring-2 ring-ink ring-offset-1 ring-offset-paper',
              )}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-micro text-ink-muted">
        <span className="tnum" role="status">
          {focus ? `${shortDate(focus.at)}, ${focus.value > 0 ? format(focus.value) : 'sin entreno'}` : 'Toca un día para verlo'}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          Menos
          {LEVELS.map((c) => (
            <span key={c} className={cx('h-2.5 w-2.5 rounded-[3px]', c)} />
          ))}
          Más
        </span>
      </div>
    </div>
  );
}
