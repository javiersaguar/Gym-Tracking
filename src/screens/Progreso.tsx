import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, PageTitle, Tabs, TextButton } from '../components/ui';
import { percent, plural, tonnage } from '../lib/format';
import { windowTotals } from '../lib/insights';
import { placeOf } from '../lib/places';
import type { Muscle, Session, Store } from '../lib/types';
import { Ciclo } from './progreso/Ciclo';
import { Descanso } from './progreso/Descanso';
import { ExerciseHistory, MuscleHistory } from './progreso/Evolucion';
import { Fuentes } from './progreso/Fuentes';
import { Fuerza } from './progreso/Fuerza';
import { Kilos } from './progreso/Kilos';
import { Mapa } from './progreso/Mapa';
import { spanName } from './progreso/comun';

/* Cada apartado responde a una pregunta: qué músculos están atendidos, si vas
   mejor que en el ciclo anterior, qué ejercicios suben, cuánto mueves y cuánto
   te cuesta descansar poco. */
const TABS = [
  { id: 'mapa', label: 'Mapa' },
  { id: 'ciclo', label: 'Ciclo' },
  { id: 'fuerza', label: 'Fuerza' },
  { id: 'kilos', label: 'Kilos' },
  { id: 'descanso', label: 'Descanso' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** Lo último que se miraba: al volver de un entreno se sigue donde se estaba. */
const seen: { tab: Tab; days: number } = { tab: 'mapa', days: 30 };

export function Progreso({
  store,
  onSession,
  onStart,
}: {
  store: Store;
  onSession: (id: string) => void;
  onStart: () => void;
}) {
  const { sessions } = store;
  const [tab, setTab] = useState<Tab>(seen.tab);
  const [days, setDays] = useState(seen.days);
  const [exercise, setExercise] = useState<{ id: string; place?: string } | null>(null);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [sources, setSources] = useState(false);
  useEffect(() => {
    seen.tab = tab;
    seen.days = days;
  }, [tab, days]);
  const said = useMemo(() => summary(sessions, days), [sessions, days]);

  if (!sessions.length) {
    return (
      <div className="grid grid-cols-1 gap-2">
        <PageTitle>Progreso</PageTitle>
        <Empty
          title="Todavía no hay nada que medir"
          body="Termina tu primer entreno y aquí verás qué músculos has trabajado, qué ejercicios suben y cómo vas frente al ciclo anterior."
          action={
            <Button variant="primary" onClick={onStart}>
              Ver qué toca hoy
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageTitle hint={said}>Progreso</PageTitle>
      <Tabs className="mt-6" items={TABS} value={tab} onChange={setTab} label="Apartados de progreso" />

      <div key={tab} role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label} className="swap pt-6">
        {tab === 'mapa' && <Mapa sessions={sessions} routines={store.routines} days={days} onDays={setDays} />}
        {tab === 'ciclo' && (
          <Ciclo
            store={store}
            onSession={onSession}
            onExercise={(id, routineId) => setExercise({ id, place: placeOf({ routineId }, store.routines) })}
          />
        )}
        {tab === 'fuerza' && <Fuerza store={store} days={days} onDays={setDays} onExercise={(id, place) => setExercise({ id, place })} />}
        {tab === 'kilos' && (
          <Kilos sessions={sessions} days={days} onDays={setDays} onMuscle={setMuscle} onExercise={(id) => setExercise({ id })} />
        )}
        {tab === 'descanso' && <Descanso sessions={sessions} rule={store.settings.restRule} days={days} onDays={setDays} />}
      </div>

      <TextButton className="mt-10" onClick={() => setSources(true)}>
        De dónde salen estas cifras
      </TextButton>

      <ExerciseHistory target={exercise} store={store} days={days} onDays={setDays} onClose={() => setExercise(null)} />
      <MuscleHistory muscle={muscle} sessions={sessions} days={days} onDays={setDays} onClose={() => setMuscle(null)} />
      <Fuentes open={sources} onClose={() => setSources(false)} />
    </div>
  );
}

/** Lo que has hecho y si es más o menos que antes, en dos frases. */
function summary(sessions: Session[], days: number): string {
  const { current, before } = windowTotals(sessions, days);
  if (!current.sessions) return `No has entrenado en ${spanName(days)}.`;
  const done = `${plural(current.sessions, 'entreno')} en ${spanName(days)}. Has movido ${tonnage(current.tonnage)}`;
  if (!before?.tonnage) return `${done}.`;
  const pct = Math.round((current.tonnage / before.tonnage - 1) * 100);
  const previous = days === 365 ? 'el año anterior' : `los ${days} días anteriores`;
  if (!pct) return `${done}, lo mismo que en ${previous}.`;
  return `${done}, un ${percent(Math.abs(pct))} ${pct > 0 ? 'más' : 'menos'} que en ${previous}.`;
}
