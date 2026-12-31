import { useMemo, useState } from 'react';
import { Button, Empty, PageTitle, ScaleDots, Segmented, cx } from '../components/ui';
import { indexTone } from '../lib/analysis';
import { duration, plural, relativeDay, tonnage } from '../lib/format';
import { muscleProgress, sessionIndex, sessionStats } from '../lib/metrics';
import { samePlace } from '../lib/places';
import { MUSCLE_LABEL, type Muscle, type Session, type Store } from '../lib/types';

const FILTERS = [
  { value: 'todos', label: 'Todos' },
  { value: 'tiron', label: 'Tirón' },
  { value: 'empuje', label: 'Empuje' },
  { value: 'pierna', label: 'Pierna' },
  { value: 'brazo', label: 'Brazo' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

const TOP: Partial<Record<Muscle, Filter>> = {
  pecho: 'empuje',
  espalda: 'tiron',
  hombro: 'brazo',
  biceps: 'brazo',
  triceps: 'brazo',
};

/** De qué fue el entreno, por el músculo que más trabajó. El nombre del día no
 *  vale: se puede cambiar, y el mismo sirve para dos rutinas. */
function kindOf(session: Session, dayShort: string | undefined, top: Muscle | undefined): Filter {
  const short = (dayShort ?? '').toLowerCase();
  if (short === 'tirón') return 'tiron';
  if (short === 'empuje' || short === 'pierna' || short === 'brazo') return short;
  if (!top) return session.exercises.length ? 'pierna' : 'todos';
  return TOP[top] ?? 'pierna';
}

const monthOf = (at: number) => {
  const raw = new Date(at).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

export function Historial({
  store,
  onOpen,
  onStart,
}: {
  store: Store;
  onOpen: (id: string) => void;
  onStart: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('todos');
  const { sessions, routines } = store;

  const rows = useMemo(() => {
    const shorts = new Map(routines.flatMap((r) => r.days.map((d) => [d.id, d.short] as const)));
    const ordered = [...sessions].sort((a, b) => b.start - a.start);
    return ordered.map((session, i) => {
      const progress = muscleProgress(session, samePlace(ordered.slice(i + 1), session, routines));
      return {
        session,
        stats: sessionStats(session),
        index: sessionIndex(progress),
        muscles: progress.slice(0, 3).map((p) => MUSCLE_LABEL[p.muscle]),
        kind: kindOf(session, shorts.get(session.dayId), progress[0]?.muscle),
      };
    });
  }, [sessions, routines]);

  const months = useMemo(() => {
    const out: { name: string; rows: typeof rows }[] = [];
    for (const r of rows) {
      if (filter !== 'todos' && r.kind !== filter) continue;
      const name = monthOf(r.session.start);
      const last = out[out.length - 1];
      if (last?.name === name) last.rows.push(r);
      else out.push({ name, rows: [r] });
    }
    return out;
  }, [rows, filter]);

  if (!rows.length) {
    return (
      <Empty
        title="Sin entrenos guardados"
        body="Cada sesión que termines queda aquí con su análisis: cómo ha ido frente a tu media, los récords y qué hacer la próxima vez."
        action={
          <Button variant="outline" onClick={onStart}>
            Ver qué toca hoy
          </Button>
        }
      />
    );
  }

  const time = rows.reduce((a, r) => a + r.stats.durationSec, 0);
  const moved = rows.reduce((a, r) => a + r.stats.tonnage, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageTitle
        hint={
          <span className="tnum">
            {plural(rows.length, 'entreno')}, {tonnage(moved)} movidos en {duration(time)} de gimnasio.
          </span>
        }
      >
        Análisis
      </PageTitle>

      <Segmented options={FILTERS} value={filter} onChange={setFilter} label="Tipo de entreno" />

      <div key={filter} className="swap grid grid-cols-1 gap-8">
        {months.map((m) => (
          <section key={m.name} className="lazy-paint">
            <h2 className="mb-1 text-caption font-semibold text-ink-muted">{m.name}</h2>
            <ul>
              {m.rows.map((r) => {
                const tone = indexTone(r.index);
                return (
                  <li key={r.session.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(r.session.id)}
                      className="pressable -mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-lg px-2 py-3 text-left hover:bg-sunken active:bg-sunken"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-caption text-ink-muted">
                          {relativeDay(r.session.start)}
                          {r.session.feel != null && <ScaleDots value={r.session.feel} />}
                        </span>
                        <span className="mt-0.5 block text-title font-semibold text-ink">{r.session.dayName}</span>
                        <span className="tnum mt-0.5 block text-caption text-ink-muted">
                          {tonnage(r.stats.tonnage)}, {plural(Math.round(r.stats.sets), 'serie')}, {duration(r.stats.durationSec)}
                        </span>
                        {r.muscles.length > 0 && (
                          <span className="block text-caption text-ink-faint">{r.muscles.join(', ')}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-right">
                        {r.index != null && <span className={cx('tnum block text-figure-lg font-semibold', tone.text)}>{r.index}</span>}
                        <span className={cx('block text-micro font-medium', tone.text)}>{tone.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!months.length && <p className="py-6 text-body text-ink-muted">Todavía no has hecho ninguno de este tipo.</p>}
      </div>
    </div>
  );
}
