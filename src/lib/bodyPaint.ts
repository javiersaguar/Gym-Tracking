import { COVERED_BY, muscleOf, type Figure } from './body3d';
import type { Light, Paint, RGB } from './bodyRenderer';
import { UNTRAINED } from './heat';
import type { ThemeName } from './theme';
import type { Muscle } from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * De qué color va cada pieza de la figura
 *
 * Los colores de los músculos los decide quien usa el visor; aquí se reparten
 * por las piezas, se apaga lo que no viene al caso y se elige la luz.
 * ──────────────────────────────────────────────────────────────────────── */

type Skin = { muted: string; other: string; base: string; light: Light };

/* La luz está medida para que el color que se ve en cada músculo sea el mismo
   que sale en la leyenda, con la mitad del cuerpo en sombra y todo. */
export const SKINS: Record<ThemeName, Skin> = {
  claro: {
    muted: '#D3D0CA',
    other: '#C9C6BF',
    base: '#DDDAD4',
    light: {
      tendon: rgb('#E9E3D6'),
      deep: rgb('#8E857C'),
      sky: [0.53, 0.54, 0.56],
      ground: [0.24, 0.23, 0.22],
      key: 0.7,
      rim: 0.3,
      gloss: 0.16,
      fiber: 1,
    },
  },
  oscuro: {
    muted: '#4B4947',
    other: '#5E5C59',
    base: '#757370',
    light: {
      tendon: rgb('#ADA79C'),
      deep: rgb('#262423'),
      sky: [0.57, 0.58, 0.61],
      ground: [0.22, 0.22, 0.23],
      key: 0.9,
      rim: 0.48,
      gloss: 0.14,
      fiber: 1,
    },
  },
};

function rgb(hex: string): RGB {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
}
const blend = (a: RGB, b: RGB, t: number): RGB => a.map((x, i) => x + ((b[i] as number) - x) * t) as RGB;

export type Look = {
  theme: ThemeName;
  /** Color de cada pieza. Recibe grupo y porción; con `null` se queda neutra. */
  colorOf: (muscle: Muscle, head: string | null) => string | null;
  focus: Muscle | null;
  /** Solo lleva color el grupo elegido, y va porción a porción. */
  detail: boolean;
  /** Porción elegida dentro del detalle. */
  lit: string | null;
};

export function paintOf(fig: Figure, { theme, colorOf, focus, detail, lit }: Look): Paint[] {
  const skin = SKINS[theme];
  const muted = rgb(skin.muted);
  // Para ver una capa profunda, las que la tapan se vuelven de cristal.
  const glass = new Set(detail && lit ? COVERED_BY[lit] : undefined);

  const parts = fig.mats.map((id): Paint => {
    const muscle = muscleOf(id);
    const dim = detail && muscle !== focus;
    const own = dim ? null : colorOf(muscle, detail ? id : null);
    let color = own ? rgb(own) : dim ? muted : rgb(UNTRAINED[theme]);
    /* Al elegir una porción, sus vecinas se apagan a medias: solo con darle
       brillo a la elegida no bastaba si no tenía trabajo y estaba en gris. */
    if (detail && lit && !dim && id !== lit) color = blend(color, muted, 0.6);
    const on = detail ? id === lit : muscle === focus;
    return {
      color,
      glow: on ? 1 : 0,
      solid: glass.has(id) ? 0 : 1,
      sink: COVERED_BY[id] && id !== lit ? 7 : 0,
      bare: on && detail && COVERED_BY[id] ? 1 : 0,
    };
  });
  const plain = (hex: string, bare: number): Paint => ({ color: rgb(hex), glow: 0, solid: 1, sink: 0, bare });
  return [...parts, plain(detail ? skin.muted : skin.other, 0), plain(skin.base, glass.size ? 1 : 0)];
}
