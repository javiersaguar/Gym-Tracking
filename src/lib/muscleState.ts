import { kg } from './format';
import { balance, muscleProgress, WEEKLY_SETS, type Balance } from './metrics';
import { samePlace } from './places';
import { MUSCLE_LABEL, MUSCLES, type Muscle, type Routine, type Session } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Estado de cada grupo muscular
 *
 * El mapa de calor no pinta kilos: pinta si el grupo está bien atendido. Un
 * gemelo puede mover poco peso y estar perfectamente cubierto, y una espalda
 * mover mucho y estar entrenada a medias.
 *
 * Cuatro componentes, cada uno de 0 a 1, y siempre visibles por separado para
 * que el número compuesto no haya que creérselo a ciegas:
 *
 *   VOLUMEN     series por semana frente a la franja publicada (`WEEKLY_SETS`)
 *   FRECUENCIA  días por semana en los que se entrena el grupo
 *   INTENSIDAD  RIR medio: cuanto más cerca del fallo, más crece (Robinson y
 *               otros, Sports Medicine, 2024)
 *   PROGRESO    índice de las últimas sesiones de ese grupo
 *
 * El volumen pone la mitad de la nota y los otros tres se reparten el resto. A
 * partes iguales, un músculo con una serie por semana salía «aceptable» solo
 * por ir cerca del fallo. Los límites de cada uno salen de estudios; el reparto
 * es criterio de la app, y por eso el mapa enseña el desglose y no solo el color.
 * ──────────────────────────────────────────────────────────────────────── */

export type Component = {
  key: 'volumen' | 'frecuencia' | 'intensidad' | 'progreso';
  label: string;
  /** 0..1. Null cuando no hay datos suficientes para opinar. */
  score: number | null;
  /** Lo medido, ya formateado. */
  detail: string;
};

export type MuscleState = {
  muscle: Muscle;
  /** 0..100. Null si el grupo no se ha entrenado en la ventana. */
  score: number | null;
  components: Component[];
  /** Frase corta que dice qué hacer. */
  verdict: string;
  setsPerWeek: number;
  tonnage: number;
  sets: number;
};

/** Al menos dos días por semana para crecer lo posible (Schoenfeld y otros,
 *  Sports Medicine, 2016). A igualdad de series importa poco (Schoenfeld, Grgic
 *  y Krieger, J Sports Sci, 2019), y por eso pesa mucho menos que el volumen. */
const IDEAL_FREQ = 2;

/** Con tres repeticiones o menos en la recámara, el esfuerzo cuenta entero. */
const RIR_HIGH = 3;

/** Lo que pone el volumen en la nota. */
const VOLUME_SHARE = 0.5;

/** De 0 a 100. Lo que no tiene dato no cuenta como cero: su parte pasa a los
 *  que sí lo tienen. */
export function grade(volume: number, others: (number | null)[]): number {
  const known = others.filter((x): x is number => x != null);
  if (!known.length) return Math.round(volume * 100);
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return Math.round((volume * VOLUME_SHARE + mean * (1 - VOLUME_SHARE)) * 100);
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

/** Puntúa una cantidad frente a una franja: 1 dentro, y cae al alejarse. */
export function bandScore(value: number, [low, high]: [number, number]): number {
  if (value <= 0) return 0;
  if (value >= low && value <= high) return 1;
  if (value < low) return clamp01(value / low);
  /* Pasarse penaliza mucho menos que quedarse corto: más volumen del
     recomendado no es un fallo, solo deja de sumar. */
  return clamp01(1 - (value - high) / (high * 1.5));
}

export const freqScore = (perWeek: number) => clamp01(perWeek / IDEAL_FREQ);

/** Null si no se ha apuntado ningún RIR: no se sabe, que no es lo mismo que mal. */
export const effortScore = (rir: number | null) => (rir == null ? null : clamp01(RIR_HIGH + 1 - rir));

function volumeComponent(b: Balance): Component {
  return {
    key: 'volumen',
    label: 'Volumen',
    score: bandScore(b.setsPerWeek, WEEKLY_SETS),
    detail: `${kg(b.setsPerWeek)} series por semana`,
  };
}

function frequencyComponent(b: Balance): Component {
  return {
    key: 'frecuencia',
    label: 'Frecuencia',
    score: freqScore(b.freqPerWeek),
    detail: `${kg(b.freqPerWeek)} días por semana`,
  };
}

function intensityComponent(b: Balance): Component {
  return {
    key: 'intensidad',
    label: 'Intensidad',
    score: effortScore(b.rirAvg),
    detail: b.rirAvg == null ? 'sin RIR apuntado' : `RIR ${kg(b.rirAvg)} de media`,
  };
}

function progressComponent(index: number | null): Component {
  if (index == null) {
    return { key: 'progreso', label: 'Progreso', score: null, detail: 'sin referencia previa' };
  }
  /* 100 = igual que tu media reciente → medio punto. 120 o más satura arriba,
     80 o menos satura abajo. */
  return {
    key: 'progreso',
    label: 'Progreso',
    score: clamp01((index - 80) / 40),
    detail: `índice ${index}`,
  };
}

function verdictFor(components: Component[], score: number | null, setsPerWeek: number): string {
  if (score == null) return 'Sin trabajo en este periodo.';

  /* La que más nota quita, no la más baja: un progreso flojo resta menos que
     un volumen a medias. */
  const weakest = components
    .filter((c): c is Component & { score: number } => c.score != null)
    .map((c) => ({ key: c.key, lost: (1 - c.score) * (c.key === 'volumen' ? 3 : 1) }))
    .sort((a, b) => b.lost - a.lost)[0];

  if (!weakest) return 'Faltan datos para opinar.';
  if (score >= 75) return 'Bien cubierto.';

  switch (weakest.key) {
    case 'volumen':
      return setsPerWeek > WEEKLY_SETS[1]
        ? `Pasa de ${WEEKLY_SETS[1]} series por semana, por encima de la referencia de la app.`
        : `Le faltan series para llegar a la referencia de ${WEEKLY_SETS[0]} por semana.`;
    case 'frecuencia':
      return 'Lo entrenas menos de dos veces por semana.';
    case 'intensidad':
      return 'El RIR medio indica que te quedaron más de tres repeticiones en reserva.';
    case 'progreso':
      return 'El índice de progreso está por debajo de tu referencia.';
  }
}

/**
 * Estado de todos los grupos en una ventana de días. `sessions` completo: la
 * ventana se aplica dentro, y el progreso necesita mirar más atrás que la
 * propia ventana para tener con qué comparar.
 */
export function muscleStates(sessions: Session[], days: number, now = Date.now(), routines: Routine[] = []): MuscleState[] {
  const bal = balance(sessions, days, now);
  const ordered = [...sessions].sort((a, b) => b.start - a.start);
  const from = now - days * 86_400_000;

  /* Índice de progreso por grupo: la media de los índices de las sesiones
     dentro de la ventana, cada una comparada contra lo que hubo antes. */
  const indices = new Map<Muscle, number[]>();
  ordered.forEach((s, i) => {
    if (s.start < from) return;
    for (const p of muscleProgress(s, samePlace(ordered.slice(i + 1), s, routines))) {
      if (p.index == null) continue;
      const list = indices.get(p.muscle) ?? [];
      list.push(p.index);
      indices.set(p.muscle, list);
    }
  });

  return MUSCLES.map((muscle) => {
    const b = bal.find((x) => x.muscle === muscle) as Balance;
    const idxList = indices.get(muscle) ?? [];
    const idx = idxList.length
      ? Math.round(idxList.reduce((a, c) => a + c, 0) / idxList.length)
      : null;

    const components = [
      volumeComponent(b),
      frequencyComponent(b),
      intensityComponent(b),
      progressComponent(idx),
    ];

    const [volume, ...others] = components.map((c) => c.score);
    const score = b.sets > 0 ? grade(volume ?? 0, others) : null;

    return {
      muscle,
      score,
      components,
      verdict: verdictFor(components, score, b.setsPerWeek),
      setsPerWeek: b.setsPerWeek,
      tonnage: b.tonnage,
      sets: b.sets,
    };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export function stateLabel(score: number | null): string {
  if (score == null) return 'Sin datos';
  if (score >= 75) return 'Bien cubierto';
  if (score >= 50) return 'Aceptable';
  if (score >= 25) return 'Flojo';
  return 'Desatendido';
}

export { MUSCLE_LABEL };
