import { useCallback, useMemo, useRef, useState } from 'react';
import { BodyView3D, type BodyPick } from '../../components/BodyView3D';
import { BarList, Columns } from '../../components/charts';
import { Icon } from '../../components/icons';
import { ComponentBar, ThermalLegend } from '../../components/thermal';
import { Card, Pill, SectionTitle, Segmented, TextButton, type PillTone } from '../../components/ui';
import { kg, listed, plural, shortDate, tonnage } from '../../lib/format';
import { headStates } from '../../lib/headState';
import { HEAD_BY_ID } from '../../lib/heads';
import { heat } from '../../lib/heat';
import { haptic } from '../../lib/hooks';
import { freshness, RECOVERY_HOURS, weeklySets, type Freshness } from '../../lib/insights';
import { WEEKLY_SETS } from '../../lib/metrics';
import { prefersReduced } from '../../lib/motion';
import { muscleStates, stateLabel, type MuscleState } from '../../lib/muscleState';
import { useThemeName } from '../../lib/theme';
import { MUSCLE_LABEL, type Muscle, type Routine, type Session } from '../../lib/types';
import { Ventana } from './comun';

type Mode = 'estado' | 'descanso';
const MODES = [
  { value: 'estado', label: 'Trabajo' },
  { value: 'descanso', label: 'Recuperación' },
] as const;

const low = (m: Muscle) => MUSCLE_LABEL[m].toLowerCase();

function toneOf(score: number | null): PillTone {
  if (score == null) return 'neutral';
  return score >= 75 ? 'good' : score >= 50 ? 'neutral' : score >= 25 ? 'warn' : 'bad';
}

/** «19 h» o «5 días»: con dos días por delante, contar horas no ayuda. */
const since = (hours: number) => (hours < RECOVERY_HOURS ? `${Math.max(1, Math.round(hours))} h` : plural(Math.floor(hours / 24), 'día'));

/** Qué conclusión se saca del mapa, para quien no quiera leer once filas. */
function coverage(states: MuscleState[]): string {
  const short = states.filter((s) => s.setsPerWeek < WEEKLY_SETS[0]).sort((a, b) => a.setsPerWeek - b.setsPerWeek);
  if (!short.length) return `Todos tus músculos llegan a ${WEEKLY_SETS[0]} series por semana.`;
  if (short.length === states.length) return `Ningún músculo llega todavía a ${WEEKLY_SETS[0]} series por semana.`;
  const names = short.slice(0, 3).map((s) => low(s.muscle));
  return short.length > 3
    ? `Lo que menos series lleva: ${listed(names)}.`
    : `Por debajo de ${WEEKLY_SETS[0]} series por semana: ${listed(names)}.`;
}

export function Mapa({ sessions, routines, days, onDays }: { sessions: Session[]; routines: Routine[]; days: number; onDays: (d: number) => void }) {
  const theme = useThemeName();
  const figure = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('estado');
  const [picked, setPicked] = useState<Muscle | null>(null);
  const [detail, setDetail] = useState<Muscle | null>(null);
  const [tapped, setTapped] = useState<BodyPick | null>(null);
  /* Hacia dónde girar la figura. Solo lo piden las listas y el detalle: quien
     toca el cuerpo ya tiene delante lo que ha tocado. */
  const [facing, setFacing] = useState<{ muscle: Muscle | null; head: string | null }>({ muscle: null, head: null });

  const states = useMemo(() => muscleStates(sessions, days, undefined, routines), [sessions, days, routines]);
  const fresh = useMemo(() => freshness(sessions), [sessions]);
  const heads = useMemo(() => (detail ? headStates(sessions, detail, days) : []), [sessions, detail, days]);
  const byMuscle = useMemo(() => new Map(states.map((s) => [s.muscle, s])), [states]);
  const byRest = useMemo(() => new Map(fresh.map((f) => [f.muscle, f])), [fresh]);
  const byHead = useMemo(() => new Map(heads.map((h) => [h.id, h])), [heads]);

  /* Estable mientras no cambien los datos: el visor vuelve a pintar el cuerpo
     entero cada vez que recibe otra función. */
  const colorOf = useCallback(
    (muscle: Muscle, head: string | null) => {
      if (mode === 'descanso') {
        const f = byRest.get(muscle);
        return f?.at == null ? null : heat(f.left / RECOVERY_HOURS, theme);
      }
      const score = head ? byHead.get(head)?.score : byMuscle.get(muscle)?.score;
      return score == null ? null : heat(score / 100, theme);
    },
    [mode, byRest, byHead, byMuscle, theme],
  );

  const showFigure = () => figure.current?.scrollIntoView({ block: 'start', behavior: prefersReduced() ? 'auto' : 'smooth' });

  const select = (m: Muscle | null) => {
    haptic(8);
    setPicked(m);
    setTapped(null);
    setFacing({ muscle: m, head: null });
    if (m) showFigure();
  };

  const open = (m: Muscle | null) => {
    haptic(8);
    setDetail(m);
    if (m) setPicked(m);
    setTapped(null);
    setFacing({ muscle: m, head: null });
    if (m) showFigure();
  };

  const state = picked ? byMuscle.get(picked) : null;
  const rest = picked ? byRest.get(picked) : null;

  /* Dentro de un detalle, tocar una de sus porciones da su nombre; tocar otra
     parte del cuerpo da el grupo y deja entrar en él sin tener que volver. */
  const onHead = !!detail && tapped?.muscle === detail && !!tapped.head;
  const score = tapped && (onHead ? byHead.get(tapped.head as string)?.score : byMuscle.get(tapped.muscle)?.score);

  return (
    <div className="grid grid-cols-1 gap-10">
      <section ref={figure} className="scroll-mt-20">
        {/* Lo descansado que está un músculo no depende de cuánto se mire atrás.
            El hueco se queda para que la figura no salte al cambiar. */}
        <div className="flex min-h-9 items-center">
          {mode === 'descanso' && !detail ? (
            <p className="text-caption text-ink-muted">Según lo que has entrenado en las dos últimas semanas.</p>
          ) : (
            <div className="min-w-0 flex-1">
              <Ventana days={days} onDays={onDays} />
            </div>
          )}
        </div>
        <Card className="mt-4 overflow-hidden">
          <div className="border-b border-line-soft p-2">
            {detail ? (
              <div className="flex h-9 items-center justify-between gap-3 px-2">
                <span className="text-body font-semibold text-ink">{MUSCLE_LABEL[detail]} por dentro</span>
                <TextButton onClick={() => open(null)}>Volver al cuerpo</TextButton>
              </div>
            ) : (
              <Segmented options={MODES} value={mode} onChange={(m) => (setMode(m), setTapped(null))} label="Qué colorea el cuerpo" />
            )}
          </div>

          {/* En proporción a la pantalla: con un alto fijo, en un móvil pequeño
              la figura no cabe entera. */}
          <div className="relative h-[clamp(320px,48dvh,440px)]">
            <BodyView3D
              className="h-full w-full"
              label={
                detail
                  ? `Figura giratoria con las porciones de ${low(detail)} coloreadas por el trabajo recibido`
                  : mode === 'descanso'
                    ? 'Figura giratoria con cada músculo coloreado según lo reciente que es su último entreno'
                    : 'Figura giratoria con cada músculo coloreado según lo cubierto que está'
              }
              colorOf={colorOf}
              focus={detail ?? picked}
              detail={!!detail}
              faceMuscle={facing.muscle}
              faceHead={detail ? facing.head : null}
              onPick={(p) => {
                if (p) haptic(8);
                setTapped(p);
                if (p && !detail) setPicked(p.muscle);
              }}
              tag={
                tapped && (
                  <div className="stamp pointer-events-auto whitespace-nowrap rounded-lg border border-line bg-paper px-3 py-2 shadow-float">
                    <p className="flex items-baseline gap-2 text-caption">
                      <span className="font-semibold text-ink">
                        {(onHead && HEAD_BY_ID[tapped.head as string]?.label) || MUSCLE_LABEL[tapped.muscle]}
                      </span>
                      <span className="tnum text-ink-muted">
                        {mode === 'descanso' && !detail ? <Rested f={byRest.get(tapped.muscle)} /> : (score ?? 'sin trabajo')}
                      </span>
                    </p>
                    {mode === 'estado' && !onHead && (
                      <TextButton icon="adelante" className="mt-0.5" onClick={() => open(tapped.muscle)}>
                        Ver por dentro
                      </TextButton>
                    )}
                  </div>
                )
              }
            />
          </div>
          <p className="border-t border-line-soft px-4 py-2.5 text-center text-micro text-ink-faint">
            Arrastra, pellizca o toca un músculo.
          </p>
        </Card>

        {mode === 'descanso' ? (
          <ThermalLegend className="mt-5" from="Descansado" to="Recién entrenado" none="Sin entrenar en dos semanas" marks={['48 h', '36', '24', '12', '0 h']} />
        ) : (
          <ThermalLegend className="mt-5" from="Desatendido" to="Bien cubierto" />
        )}
      </section>

      {detail ? (
        <section key={detail} className="swap">
          <SectionTitle hint={`Las series por semana de ${low(detail)}, repartidas entre sus partes.`}>Parte a parte</SectionTitle>
          <BarList
            zeros
            data={heads.map((h) => ({
              key: h.id,
              label: HEAD_BY_ID[h.id]?.label ?? h.id,
              value: h.setsPerWeek,
              display: h.sets > 0 ? kg(h.setsPerWeek) : 'Nada',
              swatch: h.score == null ? undefined : heat(h.score / 100, theme),
              on: facing.head === h.id,
              note: [HEAD_BY_ID[h.id]?.deep && 'Capa profunda', h.sets > 0 ? `${tonnage(h.tonnage)} en total` : 'Sin trabajo en este periodo'].filter(Boolean).join('. '),
              onClick: () => {
                haptic(8);
                setFacing({ muscle: detail, head: h.id });
                setTapped({ muscle: detail, head: h.id, x: 0, y: 0 });
                showFigure();
              },
            }))}
          />
          {heads.some((h) => !h.exact && h.sets > 0) && (
            <p className="mt-4 text-caption text-ink-muted">
              Algún ejercicio no tiene apuntado cómo se reparte y aquí va a partes iguales: sirve para ver huecos grandes, no para afinar.
            </p>
          )}
        </section>
      ) : (
        picked && (
          <Card key={`${picked}-${mode}`} as="section" className="swap p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-title font-semibold text-ink">{MUSCLE_LABEL[picked]}</h2>
              {mode === 'estado' && state && (
                <span className="flex items-center gap-2.5">
                  <Pill tone={toneOf(state.score)}>{stateLabel(state.score)}</Pill>
                  {state.score != null && <span className="tnum text-figure font-semibold text-ink">{state.score}</span>}
                </span>
              )}
            </div>
            {mode === 'descanso' ? (
              <p className="mt-2 text-body text-ink-muted">
                {rest?.at == null
                  ? 'No lo has entrenado en las dos últimas semanas.'
                  : `${plural(rest.sets, 'serie')} hace ${since(rest.hours as number)}. ${rest.left > 0 ? `Le faltan unas ${Math.ceil(rest.left)} h para las 48.` : 'Han pasado al menos 48 h.'}`}
              </p>
            ) : (
              state && (
                <>
                  {(state.score ?? 0) < 75 && <p className="mt-1.5 text-body text-ink-muted">{state.verdict}</p>}
                  <div className="mt-5 grid grid-cols-1 gap-3">
                    {state.components.map((c) => (
                      <ComponentBar key={c.key} label={c.label} score={c.score} detail={c.detail} />
                    ))}
                  </div>
                  <WeeklySets sessions={sessions} muscle={picked} />
                  <TextButton icon="adelante" className="mt-4" onClick={() => open(picked)}>
                    Ver por dentro
                  </TextButton>
                </>
              )
            )}
          </Card>
        )
      )}

      {!detail &&
        (mode === 'descanso' ? (
          <Recovery list={fresh} picked={picked} onPick={(m) => select(picked === m ? null : m)} />
        ) : (
          <section>
            <SectionTitle hint={coverage(states)}>Series por semana</SectionTitle>
            <BarList
              bandLabel={`De ${WEEKLY_SETS[0]} a ${WEEKLY_SETS[1]} series como referencia`}
              data={[...states]
                .sort((a, b) => b.setsPerWeek - a.setsPerWeek)
                .map((s) => ({
                  key: s.muscle,
                  label: MUSCLE_LABEL[s.muscle],
                  value: s.setsPerWeek,
                  display: s.sets > 0 ? kg(s.setsPerWeek) : 'Nada',
                  band: WEEKLY_SETS,
                  swatch: s.score == null ? undefined : heat(s.score / 100, theme),
                  on: picked === s.muscle,
                  onClick: () => select(picked === s.muscle ? null : s.muscle),
                }))}
            />
            <p className="mt-4 text-caption text-ink-muted">
              Una serie cuenta entera para el músculo principal y media para el que ayuda. Sujetar el peso sin moverlo queda fuera del recuento.
            </p>
          </section>
        ))}
    </div>
  );
}

/** Primero lo que aún no conviene repetir; lo que ya se puede entrenar, que
 *  suele ser casi todo, en dos columnas. */
function Recovery({ list, picked, onPick }: { list: Freshness[]; picked: Muscle | null; onPick: (m: Muscle) => void }) {
  const theme = useThemeName();
  const busy = list.filter((f) => f.left > 0);
  const ready = list.filter((f) => f.left <= 0);
  return (
    <>
      <section>
        <SectionTitle hint={busy.length ? 'La barra muestra el tiempo desde el último entreno. Las 48 horas son una referencia.' : undefined}>
          Recuperándose
        </SectionTitle>
        <BarList
          max={RECOVERY_HOURS}
          empty="Nada. Todo lleva ya más de 48 horas de descanso."
          data={busy.map((f) => ({
            key: f.muscle,
            label: MUSCLE_LABEL[f.muscle],
            value: Math.max(0.5, f.hours as number),
            display: `Le faltan unas ${Math.ceil(f.left)} h`,
            note: `Entrenado hace ${since(f.hours as number)}`,
            swatch: heat(f.left / RECOVERY_HOURS, theme),
            on: picked === f.muscle,
            onClick: () => onPick(f.muscle),
          }))}
        />
      </section>
      {ready.length > 0 && (
        <section>
          <SectionTitle hint="Tiempo desde el último entreno con al menos dos series para ese músculo.">48 horas o más</SectionTitle>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
            {ready.map((f) => (
              <li key={f.muscle}>
                <button
                  type="button"
                  onClick={() => onPick(f.muscle)}
                  aria-pressed={picked === f.muscle}
                  className="pressable -mx-2 w-[calc(100%+1rem)] rounded-lg px-2 py-2 text-left hover:bg-sunken aria-pressed:bg-sunken"
                >
                  <span className="block text-body font-medium text-ink">{MUSCLE_LABEL[f.muscle]}</span>
                  <span className="tnum mt-0.5 block text-caption text-ink-muted">
                    {f.at == null ? 'Más de dos semanas' : `Hace ${since(f.hours as number)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Rested({ f }: { f?: Freshness }) {
  if (f?.at == null) return <>sin entrenar</>;
  return f.left > 0 ? (
    <>le faltan {Math.ceil(f.left)} h</>
  ) : (
    <span className="inline-flex items-center gap-1 text-good-ink">
      <Icon name="hecho" className="h-3 w-3" /> 48 h o más
    </span>
  );
}

function WeeklySets({ sessions, muscle }: { sessions: Session[]; muscle: Muscle }) {
  const weeks = useMemo(() => weeklySets(sessions, muscle, 8), [sessions, muscle]);
  if (weeks.length < 2) return null;
  return (
    <div className="mt-6">
      <p className="mb-1 text-caption text-ink-muted">Series cada semana</p>
      <Columns
        height={116}
        data={weeks.map((w, i) => ({
          key: w.at,
          value: w.value,
          label: i === weeks.length - 1 ? 'esta semana' : `semana del ${shortDate(w.at)}`,
        }))}
        format={(v) => kg(v)}
        reference={{ value: WEEKLY_SETS[0], label: `${WEEKLY_SETS[0]}, referencia semanal` }}
      />
    </div>
  );
}
