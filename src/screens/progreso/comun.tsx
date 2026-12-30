import { useState, type ReactNode } from 'react';
import { Chips, TextButton } from '../../components/ui';

const WINDOWS = [
  { id: '7', label: '7 días' },
  { id: '14', label: '14 días' },
  { id: '30', label: '30 días' },
  { id: '90', label: '90 días' },
  { id: '365', label: 'Un año' },
] as const;

/** «los últimos 30 días». */
export const spanName = (days: number) => (days === 365 ? 'el último año' : `los últimos ${days} días`);

/** Cuánto se mira hacia atrás. Es el mismo para todos los apartados. */
export function Ventana({ days, onDays }: { days: number; onDays: (d: number) => void }) {
  return (
    <Chips
      items={WINDOWS}
      value={String(days) as (typeof WINDOWS)[number]['id']}
      onPick={(id) => onDays(Number(id))}
      label="Cuánto mirar hacia atrás"
    />
  );
}

/** Las primeras filas de una lista larga, y el botón que la enseña entera. */
export function useFold<T>(items: T[], first: number): [T[], ReactNode] {
  const [all, setAll] = useState(false);
  /* Esconder una sola fila no ahorra sitio: el botón ocupa lo mismo. */
  if (items.length <= first + 1) return [items, null];
  return [
    all ? items : items.slice(0, first),
    <TextButton key="ver" className="mt-3" onClick={() => setAll(!all)}>
      {all ? 'Ver menos' : `Ver los ${items.length}`}
    </TextButton>,
  ];
}

/** Título dentro de una hoja: un escalón por debajo del de sección. */
export function Part({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="text-body font-semibold text-ink">{title}</h3>
      {hint && <p className="mt-0.5 text-caption text-ink-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
