import { useEffect, useRef, useState, type ReactNode } from 'react';
import { facing, loadFigure, loadRelief, muscleOf, type Figure } from '../lib/body3d';
import { frame } from '../lib/bodyCamera';
import { SKINS, paintOf } from '../lib/bodyPaint';
import { createStage, type Stage } from '../lib/bodyStage';
import { useThemeName } from '../lib/theme';
import type { Muscle } from '../lib/types';
import { IconButton, cx } from './ui';

/* ────────────────────────────────────────────────────────────────────────────
 * Visor del cuerpo
 *
 * Una sola figura que se gira arrastrando, se acerca pellizcando y responde al
 * toque: se lee mejor que dos siluetas planas de delante y de detrás, porque
 * el hombro o el gemelo se ven donde están.
 *
 * Aquí solo se decide de qué color va cada pieza y hacia dónde se mira. Los
 * gestos y el dibujo están en `bodyStage`, fuera de React: si cada grado de
 * giro pasara por el estado, se repintaría la pantalla entera con él.
 * ──────────────────────────────────────────────────────────────────────── */

export type BodyPick = {
  muscle: Muscle;
  head: string | null;
  /** Dónde se ha tocado, en píxeles dentro del visor. */
  x: number;
  y: number;
};

export type BodyView3DProps = {
  /** Color de cada pieza. Recibe grupo y porción; con `null` se queda neutra. */
  colorOf: (muscle: Muscle, head: string | null) => string | null;
  /** Grupo resaltado. En el detalle, además, el único que lleva color. */
  focus?: Muscle | null;
  /** Detalle: encuadra el grupo, colorea por porción y apaga el resto. */
  detail?: boolean;
  /**
   * Grupo o porción a la que girar la figura.
   *
   * Solo cuando la orden viene de fuera del visor, por ejemplo de una fila de
   * la lista. Al tocar el propio cuerpo no: girar lo que el dedo acaba de
   * señalar se siente como si la figura huyera.
   */
  faceMuscle?: Muscle | null;
  faceHead?: string | null;
  onPick?: (pick: BodyPick | null) => void;
  /** Cartel que sigue al músculo tocado mientras se gira la figura. */
  tag?: ReactNode;
  className?: string;
  label: string;
};

/** La entrada girando se ve una vez por visita, no cada vez que se abre. */
let introduced = false;

export function BodyView3D({
  colorOf,
  focus = null,
  detail = false,
  faceMuscle = null,
  faceHead = null,
  onPick,
  tag,
  className,
  label,
}: BodyView3DProps) {
  const theme = useThemeName();
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sign = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ stage: Stage; figure: Figure } | null>(null);
  const [away, setAway] = useState(false);
  /* Un móvil viejo puede no dar WebGL2, y cualquiera puede perder el contexto
     con la app un rato en segundo plano. Hay que decirlo: un hueco en blanco
     parece una app rota, y todo esto está también en la lista de abajo. */
  const [broken, setBroken] = useState<'no-webgl' | 'perdido' | null>(null);

  const events = useRef({ onPick, goHome: () => {} });
  events.current.onPick = onPick;

  useEffect(() => {
    let gone = false;
    let stage: Stage | null = null;
    const start = async () => {
      const figure = await loadFigure();
      if (gone || !host.current || !canvas.current) return;
      const made = await createStage({
        host: host.current,
        canvas: canvas.current,
        figure,
        relief: () => loadRelief(figure),
        tag: () => sign.current,
        onTap: (tap) =>
          events.current.onPick?.(tap && { muscle: muscleOf(tap.id), head: tap.id, x: tap.x, y: tap.y }),
        onHome: () => events.current.goHome(),
        onAway: setAway,
        onLost: (lost) => setBroken(lost ? 'perdido' : null),
      });
      if (gone) {
        made.dispose();
        return;
      }
      stage = made;
      setReady({ stage: made, figure });
    };
    start().catch(() => {
      if (!gone) setBroken('no-webgl');
    });
    return () => {
      gone = true;
      stage?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const look = { theme, colorOf, focus, detail, lit: faceHead };
    ready.stage.paint(paintOf(ready.figure, look), SKINS[theme].light);
  }, [ready, theme, colorOf, focus, detail, faceHead]);

  // El detalle de un grupo lo encuadra; al salir se vuelve a ver entero.
  const framed = useRef(false);
  const inside = detail ? focus : null;
  useEffect(() => {
    if (!ready) return;
    const { stage, figure } = ready;
    if (inside) {
      stage.move(frame(figure, inside, stage.aspect()));
      framed.current = true;
    } else if (framed.current) {
      framed.current = false;
      stage.home();
    } else if (!introduced) {
      introduced = true;
      stage.arrive();
    }
  }, [ready, inside]);

  useEffect(() => {
    if (!ready) return;
    const { stage, figure } = ready;
    if (faceHead) {
      const at = facing(figure, faceHead, stage.side());
      stage.turn(at.yaw);
      stage.pin(at.pin);
    } else if (faceMuscle && !inside) {
      stage.turn(facing(figure, faceMuscle).yaw);
      stage.pin(null);
    }
  }, [ready, faceMuscle, faceHead, inside]);

  // Lo que se cierra por fuera también quita la marca de dentro.
  useEffect(() => {
    if (!tag) ready?.stage.pin(null);
  }, [ready, tag]);

  const goHome = () => {
    if (!ready) return;
    const { stage, figure } = ready;
    if (inside) stage.move(frame(figure, inside, stage.aspect()));
    else stage.home();
    stage.pin(null);
    onPick?.(null);
  };
  events.current.goHome = goHome;

  return (
    <div className={cx('relative', className)}>
      <div
        ref={host}
        role="img"
        aria-label={label}
        className={cx(
          'absolute inset-0 select-none transition-opacity duration-300 ease-out',
          ready ? 'opacity-100' : 'opacity-0',
        )}
      >
        <canvas ref={canvas} className="block h-full w-full cursor-grab active:cursor-grabbing" />
      </div>

      {!ready && !broken && (
        <p className="absolute inset-0 grid place-items-center text-caption text-ink-faint">Preparando la figura</p>
      )}

      {broken && (
        <div className="absolute inset-0 grid place-items-center bg-paper px-8">
          <p className="max-w-[22rem] text-center text-caption text-ink-muted">
            {broken === 'no-webgl'
              ? 'Este navegador no puede dibujar la figura en tres dimensiones. Los mismos datos están en la lista de abajo, músculo por músculo.'
              : 'La figura se ha quedado sin dibujar al volver a la app. Si no reaparece sola, recarga la pantalla; mientras tanto, la lista de abajo tiene los mismos datos.'}
          </p>
        </div>
      )}

      {!broken && (
        <div ref={sign} className="invisible absolute left-0 top-0 opacity-0 transition-opacity duration-200">
          {tag}
        </div>
      )}

      {ready && !broken && (
        /* Con fondo propio: al acercarse, la figura les pasa por detrás. */
        <div className="absolute bottom-1 right-1 flex flex-col gap-1">
          <IconButton
            icon="reducir"
            label="Ver la figura entera"
            onClick={goHome}
            aria-hidden={!away || !!inside}
            tabIndex={away && !inside ? 0 : -1}
            className={cx(
              'bg-paper transition-opacity duration-200',
              away && !inside ? 'opacity-100' : 'pointer-events-none opacity-0',
            )}
          />
          <IconButton
            icon="voltear"
            label="Dar la vuelta a la figura"
            className="bg-paper"
            onClick={() => {
              const half = Math.round(ready.stage.yaw() / Math.PI);
              ready.stage.turn((half + 1) * Math.PI);
            }}
          />
        </div>
      )}
    </div>
  );
}
