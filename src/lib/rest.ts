import type { LoggedSet, RestRule, Session } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Descansos que en realidad son un olvido
 *
 * El reloj mide de una serie a la siguiente. Si marca veinte segundos no es
 * que hayas descansado veinte segundos: es que se te pasó darle y estás
 * apuntando varias series de golpe. Tomarlo en serio estropea la media y hace
 * creer al análisis que ibas asfixiado.
 *
 * La regla cambia ese dato por el descanso de siempre —tres minutos— y guarda
 * lo que midió el reloj, así que se puede deshacer o cambiar de umbral sin
 * haber perdido nada. Lo que escribes a mano no se toca nunca.
 * ──────────────────────────────────────────────────────────────────────── */

export const REST_RULE: RestRule = { on: true, below: 60, value: 180 };

type RestFields = Pick<LoggedSet, 'restSec' | 'restFrom' | 'restRaw'>;

/** Lo que se guarda en la serie a partir de lo que ha medido el reloj. */
export function fromClock(measured: number | null, rule: RestRule = REST_RULE): RestFields {
  if (measured == null) return { restSec: null, restFrom: undefined, restRaw: undefined };
  const sec = Math.max(0, Math.round(measured));
  if (rule.on && sec < rule.below) return { restSec: rule.value, restFrom: 'auto', restRaw: sec };
  return { restSec: sec, restFrom: undefined, restRaw: undefined };
}

/** Un descanso escrito a mano. Manda sobre el reloj y sobre la regla. */
export function byHand(seconds: number | null): RestFields {
  return {
    restSec: seconds == null ? null : Math.max(0, Math.round(seconds)),
    restFrom: 'mano',
    restRaw: undefined,
  };
}

/** Aplica la regla a una serie ya guardada, partiendo siempre de lo medido. */
export function applyRule(set: LoggedSet, rule: RestRule): LoggedSet {
  if (set.restFrom === 'mano' || set.restSec == null) return set;
  const next = fromClock(set.restRaw ?? set.restSec, rule);
  if (next.restSec === set.restSec && next.restFrom === set.restFrom && next.restRaw === set.restRaw) return set;
  return { ...set, ...next };
}

/** Lo mismo para una sesión entera. Devuelve la misma si no hay nada que cambiar. */
export function applyRuleToSession(session: Session, rule: RestRule): Session {
  let touched = false;
  const exercises = session.exercises.map((ex) => {
    let changed = false;
    const sets = ex.sets.map((s) => {
      const next = applyRule(s, rule);
      if (next !== s) changed = true;
      return next;
    });
    if (!changed) return ex;
    touched = true;
    return { ...ex, sets };
  });
  return touched ? { ...session, exercises } : session;
}

/** Cuántas series llevan el descanso puesto por la regla y no por el reloj. */
export function autoRests(sessions: Session[]): number {
  let n = 0;
  for (const s of sessions) for (const ex of s.exercises) for (const set of ex.sets) if (set.restFrom === 'auto') n += 1;
  return n;
}
