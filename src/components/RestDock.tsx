import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { darkenBar } from '../lib/theme';
import { haptic, useNow, useTimer } from '../lib/hooks';
import { usePresence } from '../lib/motion';
import { startRest } from '../lib/timer';
import { Clock, RestDial } from './Clock';
import { Icon } from './icons';
import { Button, IconButton, cx } from './ui';

/** Lo que se va a apuntar si le das a «Hecha» ahora mismo. */
export type NextUp = {
  key: string;
  /** «Jalón cerrado» */
  exercise: string;
  /** «Serie 2» o «Serie 2, brazo derecho» */
  which: string;
  /** «54 kg × 7», o null si no hay de dónde sacarlo. */
  values: string | null;
  /** «Ciclo anterior», o null si lo has escrito tú. */
  origin: string | null;
  /** «brazos» o «piernas», para nombrar el descanso entre los dos lados. */
  limbs: string;
};

/** A partir de cinco minutos deja de ser un descanso y pasa a ser una espera:
 *  se dice, sin regañar, porque cambia cómo leer la serie siguiente. */
const LONG_SEC = 300;

/**
 * La barra del entreno: el descanso y la siguiente serie, siempre a mano.
 *
 * Es lo único que hace falta tocar cuando sales a repetir el ciclo anterior:
 * enseña qué se va a apuntar y lo apunta de un toque, sin buscar la fila.
 *
 * Cuelga del `body` porque la pantalla entra con un desplazamiento, y dentro de
 * algo que se desplaza `fixed` deja de estar fijo.
 */
export function RestDock({
  next,
  onMark,
  onStop,
  onFinish,
}: {
  next: NextUp | null;
  onMark: () => void;
  onStop: () => void;
  onFinish: () => void;
}) {
  const timer = useTimer();
  const resting = timer.startedAt != null;
  const { shown: up } = usePresence(true);
  const { mounted, shown } = usePresence(resting, 180);
  const [started, setStarted] = useState(timer.startedAt);
  if (timer.startedAt != null && timer.startedAt !== started) setStarted(timer.startedAt);

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-dock">
      <div data-shown={up} className="dock relative mx-auto max-w-lg px-3">
        {mounted && started != null && (
          <div
            data-shown={shown}
            className="peek pointer-events-auto absolute inset-x-3 bottom-[calc(100%-1.5rem)] flex items-center gap-3 rounded-t-2xl border border-b-0 border-line bg-paper px-4 pb-9 pt-3"
          >
            <RestDial from={started} />
            <div className="min-w-0 flex-1">
              <Clock from={started} className="block text-figure-lg font-semibold leading-none text-ink" />
              <p className="mt-1.5 truncate text-micro text-ink-muted">
                {timer.kind === 'brazos' ? `Descanso entre ${next?.limbs ?? 'brazos'}` : <RestCaption from={started} />}
              </p>
            </div>
            <Button onClick={onStop} buzz className="h-11 px-4">
              Listo
            </Button>
          </div>
        )}

        <div className="safe-bottom pointer-events-auto relative rounded-t-2xl border border-b-0 border-line bg-paper px-4 pt-3 shadow-float">
          {next ? (
            <div className="flex items-center gap-3">
              {!resting && (
                <IconButton
                  icon="reloj"
                  label="Empezar descanso"
                  className="swap -ml-1.5 -mr-1 text-ink-faint [animation-delay:80ms]"
                  onClick={() => {
                    haptic();
                    startRest(null, 'series');
                  }}
                />
              )}
              {/* Al volver el reloj, el texto se aparta para hacerle sitio. */}
              <div className={cx('min-w-0 flex-1', !resting && 'aside')}>
                <div key={next.key} className="swap">
                  <p className="text-caption text-ink-muted">
                    {next.which}, {next.exercise}
                  </p>
                  <p className="tnum mt-0.5 text-title font-semibold text-ink">
                    {next.values ?? 'Sin apuntar'}
                  </p>
                  {next.origin && <p className="truncate text-micro text-ink-faint">{next.origin}</p>}
                </div>
              </div>
              <Button variant="accent" icon="hecho" onClick={onMark} className="h-[3.25rem] shrink-0 px-5 max-[359px]:px-3">
                Hecha
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-title font-semibold">Todas las series hechas</p>
              <Button variant="primary" icon="bandera" onClick={onFinish} className="h-[3.25rem] px-5">
                Terminar
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function RestCaption({ from }: { from: number }) {
  const long = (useNow(10) - from) / 1000 >= LONG_SEC;
  return long ? (
    <span className="text-warn-ink">Descanso largo, se descuenta al comparar</span>
  ) : (
    'Descanso'
  );
}

/** Sin tocar la pantalla este rato, ya no la estás mirando. */
const IDLE_MS = 12_000;

/**
 * La pantalla en negro mientras descansas.
 *
 * Lo que más gasta en un entreno es la pantalla encendida, no la app. En un
 * panel OLED un píxel negro está apagado, así que durante el descanso solo
 * quedan encendidas la cuenta y lo que toca después. Es negro puro a propósito.
 * Vuelve al primer toque, y ese toque no pulsa nada de lo que haya debajo.
 */
export function NightRest({ enabled, next }: { enabled: boolean; next: NextUp | null }) {
  const timer = useTimer();
  const resting = enabled && timer.startedAt != null;
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!resting) {
      setOn(false);
      return;
    }
    let id: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(id);
      id = setTimeout(() => {
        /* Con una hoja abierta o escribiendo, no: se está haciendo algo. */
        if (document.querySelector('dialog[open]') || document.activeElement instanceof HTMLInputElement) arm();
        else setOn(true);
      }, IDLE_MS);
    };
    arm();
    window.addEventListener('pointerdown', arm, { passive: true });
    window.addEventListener('keydown', arm);
    return () => {
      clearTimeout(id);
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
    };
  }, [resting, timer.startedAt]);

  useEffect(() => {
    darkenBar(on);
    return () => darkenBar(false);
  }, [on]);

  const { mounted, shown } = usePresence(on, 200);
  const minute = Math.floor(useNow(60) / 60_000);
  if (!mounted || timer.startedAt == null) return null;

  /* La cifra se mueve unos píxeles cada minuto para no dejar marca. */
  const drift = `translate(${((minute * 7) % 25) - 12}px, ${((minute * 11) % 41) - 20}px)`;

  return createPortal(
    <button
      type="button"
      aria-label="Volver al entreno"
      onClick={() => setOn(false)}
      className={cx(
        'fixed inset-0 z-night flex cursor-default flex-col items-center justify-center bg-[#000] px-8 text-center transition-opacity',
        shown ? 'opacity-100 duration-[900ms]' : 'opacity-0 duration-pop',
      )}
    >
      <span className="block text-[#b9b9b3]" style={{ transform: drift }}>
        <Clock from={timer.startedAt} className="block text-[5.5rem] font-light leading-none tracking-tight" />
        {next && (
          <span className="mt-6 block text-body text-[#82827c]">
            {next.which}, {next.exercise}
            {next.values && <span className="tnum mt-1 block text-title font-medium text-[#b9b9b3]">{next.values}</span>}
          </span>
        )}
      </span>
      <span className="absolute inset-x-0 bottom-12 flex items-center justify-center gap-2 text-caption text-[#7d7d77]">
        <Icon name="oscuro" /> Toca para volver
      </span>
    </button>,
    document.body,
  );
}
