import { cx } from '../lib/cx';
import { HEAT, UNTRAINED, heat } from '../lib/heat';
import { useThemeName } from '../lib/theme';

/** Leyenda: la escala entera, sus dos extremos con nombre y las cifras debajo. */
export function ThermalLegend({
  from = 'Menos entrenado',
  to = 'Más entrenado',
  none = 'Sin trabajo en este periodo',
  marks = ['0', '25', '50', '75', '100'],
  className,
}: {
  from?: string;
  to?: string;
  none?: string;
  /** Las cifras de debajo, repartidas de punta a punta. */
  marks?: string[];
  className?: string;
}) {
  const theme = useThemeName();
  return (
    <div className={className}>
      <div className="flex justify-between text-micro text-ink-muted">
        <span>{from}</span>
        <span>{to}</span>
      </div>
      <span
        aria-hidden
        className="mt-1.5 block h-2 rounded-full"
        style={{ background: `linear-gradient(90deg, ${HEAT[theme].join(', ')})` }}
      />
      <div className="tnum mt-1 flex justify-between text-micro text-ink-faint">
        {marks.map((m) => (
          <span key={m}>{m}</span>
        ))}
      </div>
      <p className="mt-2.5 flex items-center gap-2 text-micro text-ink-muted">
        <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: UNTRAINED[theme] }} />
        {none}
      </p>
    </div>
  );
}

/** Uno de los componentes de la puntuación, con su barra del color de la escala. */
export function ComponentBar({ label, score, detail }: { label: string; score: number | null; detail: string }) {
  const theme = useThemeName();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-caption">
        <span className="text-ink-muted">{label}</span>
        <span className={cx('tnum', score == null ? 'text-ink-faint' : 'text-ink')}>{detail}</span>
      </div>
      {/* Sin pista de fondo: lo que se compara es el largo de unas barras con
          otras, y una pista gris convierte cada una en una barra de carga. */}
      <div className="mt-1.5 h-1.5">
        {score != null && (
          <span
            aria-hidden
            className="grow block h-full origin-left rounded-full"
            style={{ width: `${Math.max(2, score * 100)}%`, background: heat(score, theme) }}
          />
        )}
      </div>
    </div>
  );
}
