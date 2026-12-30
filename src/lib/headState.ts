import { HEADS, headSplit } from './heads';
import { exerciseStats, setCredit, WEEKLY_SETS, weeksIn } from './metrics';
import { bandScore, effortScore, freqScore, grade } from './muscleState';
import type { Muscle, Session } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Estado de cada cabeza muscular
 *
 * El mapa general dice si un grupo está atendido; este dice cómo se reparte
 * ese trabajo dentro del grupo. Son preguntas distintas: se puede tener el
 * hombro «bien cubierto» y no haber tocado el deltoides posterior en un mes,
 * y eso solo se ve bajando un nivel.
 *
 * Cada ejercicio reparte dos veces: primero cuenta series para cada grupo, con
 * `setCredit`, y después las divide entre sus cabezas con `headSplit`. La
 * referencia de cada cabeza es la franja semanal del grupo dividida a partes
 * iguales, y ese es el punto flojo conocido del cálculo: no todas las porciones
 * necesitan el mismo trabajo. Por eso la interfaz enseña las series de cada una
 * al lado del color, y marca cuándo el reparto es una estimación en vez de un
 * dato declarado del ejercicio.
 * ──────────────────────────────────────────────────────────────────────── */

export type HeadState = {
  id: string;
  muscle: Muscle;
  /** 0..100. Null si la cabeza no ha recibido trabajo en la ventana. */
  score: number | null;
  setsPerWeek: number;
  sets: number;
  tonnage: number;
  rirAvg: number | null;
  /** Días distintos con trabajo, por semana. */
  freqPerWeek: number;
  /** Falso cuando algún ejercicio no declara reparto y se ha estimado. */
  exact: boolean;
};

type Acc = {
  sets: number;
  tonnage: number;
  rirSum: number;
  rirN: number;
  days: Set<number>;
  exact: boolean;
};

/**
 * Estado de todas las cabezas de un grupo en una ventana de días.
 *
 * Devuelve siempre la lista completa del grupo, incluidas las cabezas sin
 * trabajo: en un mapa de reparto, el hueco es justo la información útil.
 */
export function headStates(
  sessions: Session[],
  muscle: Muscle,
  days: number,
  now = Date.now(),
): HeadState[] {
  const from = now - days * 86_400_000;
  const weeks = weeksIn(sessions, days, now);
  const acc = new Map<string, Acc>();

  const get = (id: string) => {
    let v = acc.get(id);
    if (!v) {
      v = { sets: 0, tonnage: 0, rirSum: 0, rirN: 0, days: new Set(), exact: true };
      acc.set(id, v);
    }
    return v;
  };

  for (const s of sessions) {
    if (s.start < from) continue;
    const dayKey = new Date(s.start).setHours(0, 0, 0, 0);

    for (const ex of s.exercises) {
      if (ex.skipped) continue;
      const share = ex.muscles.find((m) => m.muscle === muscle)?.share;
      if (!share) continue;
      const st = exerciseStats(ex);
      if (st.sets === 0) continue;
      const sets = st.sets * setCredit(ex.exerciseId, muscle, share);

      const { shares, exact } = headSplit(ex.exerciseId, muscle);
      for (const [id, part] of Object.entries(shares)) {
        if (part <= 0) continue;
        const v = get(id);
        v.sets += sets * part;
        v.tonnage += st.tonnage * share * part;
        if (!exact) v.exact = false;
        /* La frecuencia se cuenta cuando la cabeza recibe algo más que un
           roce: media serie repartida no es haber entrenado esa porción. */
        if (sets * part >= 0.5) v.days.add(dayKey);
        if (st.rirAvg != null) {
          v.rirSum += st.rirAvg;
          v.rirN += 1;
        }
      }
    }
  }

  const list = HEADS[muscle];
  /* Referencia por cabeza: la franja del grupo repartida a partes iguales. */
  const per: [number, number] = [WEEKLY_SETS[0] / list.length, WEEKLY_SETS[1] / list.length];

  return list
    .map((h): HeadState => {
      const v = acc.get(h.id);
      const setsPerWeek = (v?.sets ?? 0) / weeks;
      const freqPerWeek = (v?.days.size ?? 0) / weeks;
      const rirAvg = v && v.rirN > 0 ? v.rirSum / v.rirN : null;

      return {
        id: h.id,
        muscle,
        score:
          v && v.sets > 0
            ? grade(bandScore(setsPerWeek, per), [freqScore(freqPerWeek), effortScore(rirAvg)])
            : null,
        setsPerWeek,
        sets: v?.sets ?? 0,
        tonnage: v?.tonnage ?? 0,
        rirAvg,
        freqPerWeek,
        exact: v?.exact ?? true,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
