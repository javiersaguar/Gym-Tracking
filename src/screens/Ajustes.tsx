import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Confirm, Sheet } from '../components/Sheet';
import { download } from '../components/banners';
import { ActionRow, Button, PageTitle, Pill, SectionTitle, Segmented, Stepper, SwitchRow } from '../components/ui';
import { addSessions, updateRestRule, updateSettings } from '../lib/actions';
import { fromCsv, toCsv } from '../lib/csv';
import { clock, hhmm, kg, plural, relativeDay } from '../lib/format';
import { autoRests } from '../lib/rest';
import { MAIN_ROUTINE, VILLAGE_ROUTINE, activeRoutine } from '../lib/routine';
import { REASON_LABEL, listSnapshots, readSnapshot, type SnapshotInfo } from '../lib/snapshots';
import {
  exportJson,
  importJson,
  isDemo,
  markBackedUp,
  resetAll,
  resetRoutine,
  sessionsSinceBackup,
  storageInfo,
} from '../lib/storage';
import { toast } from '../lib/toast';
import type { Settings, Store } from '../lib/types';

const THEMES: readonly { value: Settings['theme']; label: string }[] = [
  { value: 'auto', label: 'Como el móvil' },
  { value: 'claro', label: 'Claro' },
  { value: 'oscuro', label: 'Oscuro' },
];

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * Saca los datos del móvil. Se ofrece antes compartir, que es lo que de verdad
 * los pone a salvo: una descarga se queda en el mismo teléfono.
 */
async function save(format: 'json' | 'csv', store: Store) {
  const csv = format === 'csv';
  /* La marca del principio es lo que hace que Excel abra bien los acentos. */
  const body = csv ? `\uFEFF${toCsv(store.sessions)}` : exportJson();
  const type = csv ? 'text/csv;charset=utf-8' : 'application/json';
  const name = `gym-tracking-${stamp()}.${format}`;
  const file = new File([body], name, { type });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Copia de Gym Tracking' });
      if (!csv) markBackedUp();
      toast('Copia compartida');
      return;
    } catch (e) {
      /* Cerrar el menú de compartir es cambiar de idea, no pedir otra cosa. */
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  download(body, name, type);
  if (!csv) markBackedUp();
  toast(csv ? 'Registro descargado en CSV' : 'Copia descargada');
}

export function Ajustes({ store }: { store: Store }) {
  const { settings, sessions } = store;
  const { restRule: rule } = settings;
  const fileInput = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'todo' | 'rutina' | null>(null);
  const [copies, setCopies] = useState(false);
  const [info, setInfo] = useState<{ persisted: boolean; usedKB: number | null } | null>(null);
  const [snaps, setSnaps] = useState<SnapshotInfo[]>([]);
  const demo = isDemo();

  const refresh = useCallback(() => {
    void storageInfo().then(setInfo);
    void listSnapshots().then(setSnaps);
  }, []);
  useEffect(refresh, [refresh, sessions.length]);

  const pending = sessionsSinceBackup(store);
  const corrected = useMemo(() => autoRests(sessions), [sessions]);
  const routine = activeRoutine(store);
  const factory = routine.id === MAIN_ROUTINE || routine.id === VILLAGE_ROUTINE;
  const latest = snaps[0];

  const restore = (text: string) => {
    const result = importJson(text);
    setBackup(null);
    toast(result.ok ? `Copia restaurada, con ${plural(result.sessions, 'entreno')}` : result.error);
    refresh();
  };

  const importFile = (text: string) => {
    // Archivos de iOS puede identificar un JSON como texto o como documento
    // genérico. El contenido distingue la copia completa del registro CSV.
    const raw = text.trimStart();
    if (raw.startsWith('{') || raw.startsWith('[')) {
      if (sessions.length || store.active) setBackup(raw);
      else restore(raw);
      return;
    }
    const result = fromCsv(raw);
    if (!result.ok) return toast(result.error);
    const added = addSessions(result.data.sessions);
    toast(added ? `${plural(added, 'entreno añadido', 'entrenos añadidos')}` : 'Ya los tenías todos');
  };

  return (
    <div className="grid grid-cols-1 gap-10">
      <PageTitle>Ajustes</PageTitle>

      {pending >= settings.backupEvery && (
        <section className="-mt-4 rounded-xl bg-warn-wash p-5">
          <h2 className="text-title font-semibold text-warn-ink">Toca sacar una copia</h2>
          <p className="mt-1 text-body text-ink-muted">
            Llevas {plural(pending, 'entreno')} sin guardar ninguna fuera del móvil.
          </p>
          <Button variant="primary" icon="compartir" className="mt-4" onClick={() => void save('json', store)}>
            Guardar una copia
          </Button>
        </section>
      )}

      <section>
        <SectionTitle>Descansos</SectionTitle>
        <SwitchRow
          title="Corregir los que se te olvidan"
          hint={`Si el reloj marca menos de ${clock(rule.below)}, se cuenta como ${clock(rule.value)}. Se conserva el tiempo original.`}
          on={rule.on}
          onChange={(on) => updateRestRule({ on })}
        />
        {rule.on && (
          <div className="swap">
            <StepRow title="Menos de">
              <Stepper
                label="el mínimo creíble"
                value={clock(rule.below)}
                onDown={() => updateRestRule({ below: rule.below - 15 })}
                onUp={() => updateRestRule({ below: rule.below + 15 })}
                downDisabled={rule.below <= 15}
                upDisabled={rule.below >= 120}
                className="min-w-[8.5rem] justify-between"
              />
            </StepRow>
            <StepRow title="Cuenta como">
              <Stepper
                label="el descanso por defecto"
                value={clock(rule.value)}
                onDown={() => updateRestRule({ value: rule.value - 30 })}
                onUp={() => updateRestRule({ value: rule.value + 30 })}
                downDisabled={rule.value - 30 < rule.below}
                upDisabled={rule.value >= 600}
                className="min-w-[8.5rem] justify-between"
              />
            </StepRow>
          </div>
        )}
        <p className="text-caption text-ink-muted">
          {corrected
            ? `Ahora mismo hay ${plural(corrected, 'serie')} así en tu histórico. Lo que midió el reloj se guarda, y vuelve si lo apagas.`
            : 'Los que escribes a mano no se tocan nunca.'}
        </p>
      </section>

      <section>
        <SectionTitle>Durante el entreno</SectionTitle>
        <StepRow title="Salto de peso" hint="Se aplica a los ejercicios con discos. Los de placas siguen su escala. Puedes escribir cualquier peso.">
          <Stepper
            label="el salto de peso"
            value={`${kg(settings.weightStep)} kg`}
            onDown={() => updateSettings({ weightStep: Math.max(0.5, settings.weightStep - 0.5) })}
            onUp={() => updateSettings({ weightStep: Math.min(10, settings.weightStep + 0.5) })}
            downDisabled={settings.weightStep <= 0.5}
            upDisabled={settings.weightStep >= 10}
            className="min-w-[8.5rem] justify-between"
          />
        </StepRow>
        <SwitchRow
          title="Pantalla siempre encendida"
          hint="No se bloquea mientras haya un entreno abierto. Es lo que más batería gasta."
          on={settings.keepAwake}
          onChange={(keepAwake) => updateSettings({ keepAwake })}
        />
        <SwitchRow
          title="Oscurecer al descansar"
          hint="A los 12 segundos sin tocar nada queda solo el reloj sobre negro. Ahorra batería en pantallas OLED."
          on={settings.dimOnRest}
          onChange={(dimOnRest) => updateSettings({ dimOnRest })}
        />
      </section>

      <section>
        <SectionTitle>Aspecto</SectionTitle>
        <Segmented options={THEMES} value={settings.theme} onChange={(theme) => updateSettings({ theme })} label="Tema" />
      </section>

      <section>
        <SectionTitle hint="Todo vive en este móvil: no hay cuenta ni servidor, y por eso funciona sin cobertura.">Tus datos</SectionTitle>

        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-caption text-ink-muted">
          {info && (
            <Pill tone={info.persisted ? 'good' : 'warn'} icon={info.persisted ? 'protegido' : 'aviso'}>
              {info.persisted ? 'Protegidos por el móvil' : 'Sin proteger'}
            </Pill>
          )}
          <span className="tnum">
            {plural(sessions.length, 'entreno')}
            {info?.usedKB != null && `, ${info.usedKB} KB`}
          </span>
        </div>
        {info && !info.persisted && (
          <p className="mb-4 text-caption text-ink-muted">
            Añade la app a la pantalla de inicio para que el móvil no la vacíe cuando ande justo de espacio.
          </p>
        )}

        <ActionRow
          icon="compartir"
          title="Guardar una copia"
          hint="Con todo dentro: entrenos, rutinas y ajustes."
          disabled={demo}
          onClick={() => void save('json', store)}
        />
        <ActionRow
          icon="tabla"
          title="Exportar a CSV"
          hint="Una fila por serie, para abrirlo en Excel."
          disabled={demo}
          onClick={() => void save('csv', store)}
        />
        <ActionRow
          icon="historia"
          title="Copias automáticas"
          hint={
            latest
              ? `${plural(snaps.length, 'copia')} en este móvil, la última ${relativeDay(latest.at).toLowerCase()} a las ${hhmm(latest.at)}.`
              : 'Se hace una al terminar cada entreno y antes de cada cambio grande.'
          }
          disabled={!snaps.length || demo}
          onClick={() => setCopies(true)}
        />
        <ActionRow
          icon="cargar"
          title="Importar JSON o CSV"
          hint="El JSON restaura la copia completa. El CSV añade los entrenos que falten."
          disabled={demo}
          onClick={() => fileInput.current?.click()}
        />

        <StepRow title="Recordármelo" hint="Entrenos que pueden pasar sin guardar una copia.">
          <Stepper
            label="los entrenos entre copias"
            value={settings.backupEvery}
            onDown={() => updateSettings({ backupEvery: Math.max(2, settings.backupEvery - 1) })}
            onUp={() => updateSettings({ backupEvery: Math.min(40, settings.backupEvery + 1) })}
            downDisabled={settings.backupEvery <= 2}
            upDisabled={settings.backupEvery >= 40}
            className="min-w-[8.5rem] justify-between"
          />
        </StepRow>

        <input
          ref={fileInput}
          type="file"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              importFile(await file.text());
            } catch {
              toast('No se ha podido leer el archivo. Guárdalo en Archivos y vuelve a elegirlo.');
            }
          }}
        />
      </section>

      <section>
        <SectionTitle>Volver a empezar</SectionTitle>
        <ActionRow
          icon="deshacer"
          title={`Restaurar «${routine.name}»`}
          hint={factory ? 'Como venía de fábrica. Tus entrenos no se tocan.' : 'Solo para las dos que traía la app. Esta la has creado tú.'}
          disabled={!factory}
          onClick={() => setConfirm('rutina')}
        />
        <ActionRow
          icon="borrar"
          tone="bad"
          title="Borrar todo"
          hint="Entrenos, rutinas y ajustes."
          disabled={demo}
          onClick={() => setConfirm('todo')}
        />
      </section>

      <section>
        <SectionTitle>Créditos</SectionTitle>
        <div className="grid grid-cols-1 gap-2 text-caption text-ink-muted">
          <p>
            Anatomía: BodyParts3D, © The Database Center for Life Science licensed under{' '}
            <a className="font-medium text-accent" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC Attribution 4.0 International
            </a>
            . Se simplificó la malla, se ajustó el volumen y se añadieron el dorsal ancho, el recto y el transverso abdominales y el ligamento de la columna. La figura articulada usa una cabeza de maniquí y manos cerradas.
          </p>
          <p>Iconos de Phosphor Icons, licencia MIT. Tipografía Instrument Serif, licencia OFL.</p>
        </div>
      </section>

      <Sheet open={copies} onClose={() => setCopies(false)} title="Copias automáticas">
        <p className="mb-2 text-caption text-ink-muted">
          Antes de recuperar una se guarda lo de ahora, así que siempre puedes volver. Si borras los datos del navegador, se
          van con ellos.
        </p>
        {snaps.map((s) => (
          <ActionRow
            key={s.at}
            icon="copia"
            title={`${relativeDay(s.at)} a las ${hhmm(s.at)}`}
            hint={`${plural(s.sessions, 'entreno')}. ${REASON_LABEL[s.reason]}.`}
            trailing={<span className="text-caption font-semibold text-accent">Recuperar</span>}
            onClick={async () => {
              const raw = await readSnapshot(s.at);
              const r = raw == null ? null : importJson(raw, 'recuperar');
              setCopies(false);
              toast(!r ? 'Esa copia no se ha podido leer' : r.ok ? `Recuperada, con ${plural(r.sessions, 'entreno')}` : r.error);
              refresh();
            }}
          />
        ))}
      </Sheet>

      <Confirm
        open={backup !== null}
        onClose={() => setBackup(null)}
        title="¿Restaurar la copia JSON?"
        body="Se sustituirán los entrenos, la sesión en curso, las rutinas y los ajustes de este dispositivo por los de la copia."
        yes="Restaurar"
        onYes={() => backup && restore(backup)}
      />
      <Confirm
        open={confirm === 'rutina'}
        onClose={() => setConfirm(null)}
        title={`Restaurar «${routine.name}»`}
        body="Los días y ejercicios que hayas añadido, quitado o movido en ella se pierden. Tus entrenos se quedan como están."
        yes="Restaurar"
        onYes={() => {
          resetRoutine();
          setConfirm(null);
          toast('Rutina restaurada');
        }}
      />
      <Confirm
        open={confirm === 'todo'}
        onClose={() => setConfirm(null)}
        title="Borrar todo"
        body={`Se van ${plural(sessions.length, 'entreno')}, las rutinas y los ajustes. Queda una copia automática en este móvil por si te arrepientes.`}
        yes="Borrar todo"
        onYes={() => {
          resetAll();
          setConfirm(null);
          toast('Todo borrado');
        }}
      />
    </div>
  );
}

/** Una cifra que se cambia de paso en paso, con su nombre al lado. */
function StepRow({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-ink">{title}</p>
        {hint && <p className="mt-0.5 text-caption text-ink-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
