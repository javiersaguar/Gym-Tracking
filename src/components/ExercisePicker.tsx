import { useMemo, useState } from 'react';
import { haptic } from '../lib/hooks';
import { CATALOG_IDS, makeExercise } from '../lib/routine';
import { MUSCLES, MUSCLE_LABEL, type Muscle } from '../lib/types';
import { ExerciseThumb } from './ExerciseThumb';
import { Icon } from './icons';

/** Sin acentos ni mayúsculas: en el móvil nadie escribe «tríceps» con tilde. */
const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const CATALOG = CATALOG_IDS.map((id) => {
  const { name, muscles } = makeExercise(id, 1);
  const main = muscles[0]?.muscle ?? 'espalda';
  return { id, name, main, search: plain([name, ...muscles.map((m) => MUSCLE_LABEL[m.muscle])].join(' ')) };
}).sort((a, b) => a.name.localeCompare(b.name, 'es'));

/**
 * El catálogo, agrupado por músculo y con buscador. Lo usan el entreno, para
 * añadir algo solo por hoy, y la rutina, para añadirlo a un día.
 */
export function ExercisePicker({ taken, onPick }: { taken: ReadonlySet<string>; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const hits = CATALOG.filter((x) => words.every((w) => x.search.includes(w)));
    /* Buscando «tríceps» salen antes los de tríceps que los que solo lo rozan. */
    const named = (m: Muscle) => words.some((w) => plain(MUSCLE_LABEL[m]).startsWith(w));
    return MUSCLES.map((m): [Muscle, typeof hits] => [m, hits.filter((x) => x.main === m)])
      .filter(([, l]) => l.length)
      .sort(([a], [b]) => Number(named(b)) - Number(named(a)));
  }, [query]);

  return (
    <div className="pb-2">
      <div className="sticky top-0 z-[1] -mx-5 bg-paper px-5 pb-3">
        <label className="relative block">
          <span className="sr-only">Buscar un ejercicio</span>
          <Icon name="buscar" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nombre o músculo"
            className="field pl-10"
          />
        </label>
      </div>
      {groups.map(([muscle, list]) => (
        <section key={muscle} className="mb-4">
          <h3 className="mb-1 text-caption font-semibold text-ink-muted">{MUSCLE_LABEL[muscle]}</h3>
          <ul>
            {list.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  onClick={() => {
                    haptic();
                    onPick(x.id);
                  }}
                  className="pressable -mx-2 flex min-h-[3.25rem] w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-sunken active:bg-sunken"
                >
                  <ExerciseThumb id={x.id} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-body text-ink">{x.name}</span>
                  {taken.has(x.id) ? (
                    <span className="text-micro text-ink-faint">Ya está</span>
                  ) : (
                    <Icon name="mas" className="h-3.5 w-3.5 text-ink-faint" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups.length && (
        <p className="py-10 text-body text-ink-muted">No hay ningún ejercicio con «{query.trim()}» en el catálogo.</p>
      )}
    </div>
  );
}
