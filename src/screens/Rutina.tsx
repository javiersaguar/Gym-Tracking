import { useMemo, useState } from 'react';
import { DayStrip } from '../components/DayStrip';
import { ExercisePicker } from '../components/ExercisePicker';
import { ExerciseThumb } from '../components/ExerciseThumb';
import { Glide } from '../components/Glide';
import { RoutineSwitch } from '../components/RoutineSwitch';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/icons';
import { ActionRow, Button, IconButton, PageTitle, SectionTitle, Stepper, TextButton } from '../components/ui';
import {
  addDay,
  addExerciseToDay,
  cycleState,
  deleteRoutine,
  duplicateRoutine,
  moveDay,
  moveExerciseInDay,
  removeDay,
  removeExerciseFromDay,
  renameDay,
  renameRoutine,
  restoreRoutine,
  setPlannedSets,
  switchRoutine,
  toggleRestDay,
} from '../lib/actions';
import { percent, plural } from '../lib/format';
import { haptic } from '../lib/hooks';
import { getStore } from '../lib/storage';
import { toast } from '../lib/toast';
import { MUSCLE_LABEL, type Store } from '../lib/types';

/* Unos dos minutos y medio por serie, entre trabajo y descanso. El descanso no
   se configura, lo decide el gimnasio: es una orientación y se dice «unos». */
const SEC_PER_SET = 150;

type Naming = { what: 'dia' | 'rutina' | 'copia'; id: string; value: string };

export function Rutina({
  store,
  onStart,
  onNavigate,
}: {
  store: Store;
  onStart: (dayId: string) => void;
  onNavigate: (to: string) => void;
}) {
  const { routine, day: due } = useMemo(() => cycleState(store), [store]);
  const { days } = routine;
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<'ejercicio' | 'dia' | 'nuevo' | 'rutina' | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);

  const day = days.find((d) => d.id === picked) ?? due;
  const at = days.indexOf(day);
  const sets = day.exercises.reduce((a, e) => a + e.plannedSets, 0);
  const close = () => setSheet(null);

  /** Hace el cambio y deja deshacerlo, en vez de preguntar antes. */
  const undoable = (text: string, run: () => void) => {
    const index = store.routines.indexOf(routine);
    haptic();
    run();
    toast(text, { label: 'Deshacer', run: () => restoreRoutine(routine, index, getStore().routineId !== routine.id) });
  };

  return (
    <div className="grid grid-cols-1 gap-8">
      <div className="flex items-start justify-between gap-3">
        <PageTitle hint="Lo que cambies vale para los próximos entrenos. Los ya hechos se quedan como están.">Rutina</PageTitle>
      </div>

      <div className="flex items-center justify-between gap-2">
        <RoutineSwitch store={store} className="min-w-0" />
        <IconButton icon="opciones" label={`Opciones de la rutina ${routine.name}`} onClick={() => setSheet('rutina')} className="-mr-3" />
      </div>

      <DayStrip
        days={days}
        selected={day.id}
        today={due.id}
        onPick={(d) => setPicked(d.id)}
        trailing={
          <button
            type="button"
            aria-label="Añadir un día al ciclo"
            onClick={() => setSheet('nuevo')}
            className="pressable grid h-[4.25rem] w-14 shrink-0 place-items-center rounded-lg border border-dashed border-line-strong text-ink-muted"
          >
            <Icon name="mas" />
          </button>
        }
      />

      <section key={day.id} className="swap">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-display">{day.name}</h2>
            <p className="tnum mt-1.5 text-caption text-ink-muted">
              Día {day.index} de {days.length}
              {day.rest
                ? ', de descanso'
                : `, con ${plural(day.exercises.length, 'ejercicio')} y ${plural(sets, 'serie')}. Unos ${Math.round((sets * SEC_PER_SET) / 60)} min`}
              .
            </p>
          </div>
          <IconButton icon="opciones" label={`Opciones del día ${day.index}`} onClick={() => setSheet('dia')} className="-mr-3" />
        </div>

        {day.rest ? (
          <div className="mt-6 flex items-center gap-4 rounded-xl bg-sunken p-5">
            <Icon name="descanso" className="h-7 w-7 text-ink-muted" />
            <p className="text-body text-ink-muted">Este día no se entrena. Si te apetece hacer algo, elige otro arriba y pulsa «Entrenar este día».</p>
          </div>
        ) : (
          <>
            <Button variant="primary" size="lg" buzz className="mt-5" onClick={() => onStart(day.id)} disabled={!day.exercises.length}>
              Entrenar este día
              <Icon name="flecha" className="h-4 w-4" />
            </Button>

            <div className="mt-8">
              <SectionTitle
                action={
                  day.exercises.length > 0 && (
                    <TextButton
                      icon={editing ? 'hecho' : 'editar'}
                      onClick={() => {
                        haptic(8);
                        setEditing(!editing);
                      }}
                    >
                      {editing ? 'Listo' : 'Editar'}
                    </TextButton>
                  )
                }
              >
                Ejercicios
              </SectionTitle>

              <Glide className="grid grid-cols-1 gap-2">
                {day.exercises.map((ex, i) => (
                  /* La clave sigue al ejercicio y no a su puesto: así, al
                     cambiarlo de orden, se le ve ir de un sitio a otro. */
                  <article
                    key={`${ex.id}-${day.exercises.slice(0, i).filter((e) => e.id === ex.id).length}`}
                    data-glide
                    data-leave
                    className="card p-3"
                  >
                    <div className="flex items-center gap-3">
                      <ExerciseThumb id={ex.id} size="md" label={ex.name} />
                      <div className="min-w-0 flex-1">
                        <p className="text-body font-semibold leading-snug text-ink">{ex.name}</p>
                        <p className="mt-0.5 text-caption text-ink-muted">
                          {ex.muscles.map((m) => `${MUSCLE_LABEL[m.muscle]} ${percent(m.share * 100)}`).join(', ')}
                        </p>
                        <p className="tnum mt-0.5 text-caption text-ink-faint">
                          {plural(ex.plannedSets, 'serie')} de {ex.repRange[0]} a {ex.repRange[1]} repeticiones
                        </p>
                      </div>
                    </div>
                    {ex.notes && <p className="mt-2 text-caption text-ink-muted">{ex.notes}</p>}
                    {editing && (
                      <div className="unfold mt-3 flex items-center justify-between gap-1">
                        <Stepper
                          label={`series de ${ex.name}`}
                          value={ex.plannedSets}
                          onDown={() => setPlannedSets(day.id, i, ex.plannedSets - 1)}
                          onUp={() => setPlannedSets(day.id, i, ex.plannedSets + 1)}
                          downDisabled={ex.plannedSets <= 1}
                          upDisabled={ex.plannedSets >= 10}
                        />
                        <span className="flex">
                          <IconButton
                            icon="subir"
                            iconClass="h-4 w-4"
                            label={`Subir ${ex.name}`}
                            disabled={i === 0}
                            onClick={() => {
                              haptic(8);
                              moveExerciseInDay(day.id, i, i - 1);
                            }}
                          />
                          <IconButton
                            icon="bajar"
                            iconClass="h-4 w-4"
                            label={`Bajar ${ex.name}`}
                            disabled={i === day.exercises.length - 1}
                            onClick={() => {
                              haptic(8);
                              moveExerciseInDay(day.id, i, i + 1);
                            }}
                          />
                          <IconButton
                            icon="borrar"
                            iconClass="h-[18px] w-[18px]"
                            label={`Quitar ${ex.name}`}
                            onClick={() => undoable(`${ex.name}, fuera del día ${day.index}`, () => removeExerciseFromDay(day.id, i))}
                          />
                        </span>
                      </div>
                    )}
                  </article>
                ))}
                {!day.exercises.length && <p className="text-body text-ink-muted">Este día está vacío. Añade el primer ejercicio.</p>}
                <div data-glide>
                  <Button
                    variant="quiet"
                    icon="mas"
                    block
                    onClick={() => setSheet('ejercicio')}
                    className="h-14 border border-dashed border-line-strong"
                  >
                    Añadir un ejercicio
                  </Button>
                </div>
              </Glide>
            </div>
          </>
        )}
      </section>

      <Sheet open={sheet === 'ejercicio'} onClose={close} title={`Añadir al día ${day.index}`}>
        <ExercisePicker
          taken={new Set(day.exercises.map((e) => e.id))}
          onPick={(id) => {
            addExerciseToDay(day.id, id, 2);
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'nuevo'} onClose={close} title={`Un día más, detrás del ${day.index}`}>
        <ActionRow
          icon="rutina"
          title="De entreno"
          hint="Empieza vacío y le añades los ejercicios."
          onClick={() => {
            addDay(routine.id, at, false);
            setPicked(null);
            close();
            const fresh = getStore().routines.find((r) => r.id === routine.id)?.days[at + 1];
            if (fresh) setPicked(fresh.id);
          }}
        />
        <ActionRow
          icon="descanso"
          title="De descanso"
          hint="El ciclo lo cuenta y pasa al siguiente al día siguiente."
          onClick={() => {
            addDay(routine.id, at, true);
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'dia'} onClose={close} title={`Día ${day.index}, ${day.name.toLowerCase()}`}>
        <ActionRow
          icon="editar"
          title="Cambiar el nombre"
          onClick={() => {
            close();
            setNaming({ what: 'dia', id: day.id, value: day.name });
          }}
        />
        <ActionRow
          icon={day.rest ? 'rutina' : 'descanso'}
          title={day.rest ? 'Convertirlo en día de entreno' : 'Convertirlo en descanso'}
          hint={day.rest ? undefined : 'Sus ejercicios se guardan por si lo vuelves a cambiar.'}
          onClick={() => {
            haptic(8);
            toggleRestDay(day.id);
            close();
          }}
        />
        {at > 0 && (
          <ActionRow
            icon="subir"
            title="Ponerlo un día antes"
            onClick={() => {
              setPicked(day.id);
              moveDay(routine.id, at, at - 1);
              close();
            }}
          />
        )}
        {at < days.length - 1 && (
          <ActionRow
            icon="bajar"
            title="Ponerlo un día después"
            onClick={() => {
              setPicked(day.id);
              moveDay(routine.id, at, at + 1);
              close();
            }}
          />
        )}
        {days.length > 1 && (
          <ActionRow
            icon="borrar"
            tone="bad"
            title="Quitar este día"
            onClick={() => {
              close();
              setPicked(days[at + 1]?.id ?? days[at - 1]?.id ?? null);
              undoable(`Día ${day.index} quitado`, () => removeDay(day.id));
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheet === 'rutina'} onClose={close} title={routine.name}>
        <ActionRow
          icon="editar"
          title="Cambiar el nombre"
          onClick={() => {
            close();
            setNaming({ what: 'rutina', id: routine.id, value: routine.name });
          }}
        />
        <ActionRow
          icon="copiar"
          title="Crear otra a partir de esta"
          hint="Una copia para cambiarla sin tocar la original."
          onClick={() => {
            close();
            setNaming({ what: 'copia', id: routine.id, value: `${routine.name} 2` });
          }}
        />
        <ActionRow
          icon="ajustes"
          title="Restaurar la original"
          hint="Está en Ajustes, junto a la copia de tus datos."
          onClick={() => onNavigate('/ajustes')}
        />
        {store.routines.length > 1 && (
          <ActionRow
            icon="borrar"
            tone="bad"
            title="Borrar esta rutina"
            hint="Los entrenos que hiciste con ella se quedan."
            onClick={() => {
              close();
              setPicked(null);
              undoable(`${routine.name}, borrada`, () => deleteRoutine(routine.id));
            }}
          />
        )}
      </Sheet>

      <NameSheet
        naming={naming}
        onClose={() => setNaming(null)}
        onSave={({ what, id, value }) => {
          if (what === 'dia') renameDay(id, value);
          else if (what === 'rutina') renameRoutine(id, value);
          else {
            const copy = duplicateRoutine(id, value);
            if (copy) switchRoutine(copy);
            setPicked(null);
          }
          setNaming(null);
        }}
      />
    </div>
  );
}

const NAME_TITLE: Record<Naming['what'], string> = {
  dia: 'Nombre del día',
  rutina: 'Nombre de la rutina',
  copia: 'Nombre de la rutina nueva',
};

function NameSheet({
  naming,
  onClose,
  onSave,
}: {
  naming: Naming | null;
  onClose: () => void;
  onSave: (n: Naming) => void;
}) {
  return (
    <Sheet open={!!naming} onClose={onClose} title={naming && NAME_TITLE[naming.what]}>
      {naming && (
        <form
          key={`${naming.what}-${naming.id}`}
          className="pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get('nombre') ?? '').trim();
            if (value) onSave({ ...naming, value });
          }}
        >
          <input
            name="nombre"
            defaultValue={naming.value}
            aria-label={NAME_TITLE[naming.what]}
            maxLength={40}
            required
            autoComplete="off"
            enterKeyHint="done"
            className="field"
          />
          <Button type="submit" variant="primary" size="lg" block className="mt-3">
            Guardar
          </Button>
        </form>
      )}
    </Sheet>
  );
}
