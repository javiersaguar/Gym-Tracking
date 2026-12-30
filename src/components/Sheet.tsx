import { type PointerEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { cx } from '../lib/cx';
import { prefersReduced, project, rubberband, spring, usePresence } from '../lib/motion';
import { IconButton } from './ui';

type Content = { title?: ReactNode; children: ReactNode; footer?: ReactNode };

/**
 * Hoja que sube desde abajo.
 *
 * Es un `<dialog>` de verdad: el foco no se escapa, Escape y el gesto de atrás
 * de Android la cierran y lo de debajo queda inerte sin tener que programarlo.
 * Se puede tirar de la cabecera para quitarla, y al soltar sigue con la
 * velocidad que llevara el dedo.
 */
export function Sheet({ open, onClose, ...content }: Content & { open: boolean; onClose: () => void }) {
  const { mounted, shown } = usePresence(open, 240);
  /* Mientras sale sigue enseñando lo último: quien la abre suele vaciar su
     contenido en el mismo gesto que la cierra. */
  const last = useRef<Content>(content);
  if (open) last.current = content;
  if (!mounted) return null;
  return <SheetBody shown={shown} onClose={onClose} {...last.current} />;
}

function SheetBody({ shown, onClose, title, children, footer }: Content & { shown: boolean; onClose: () => void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const springMotion = useRef<Animation[]>([]);
  const drag = useRef<{ id: number; y: number; at: number; dy: number; v: number } | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const back = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    /* Al panel y no al primer campo: en el móvil eso abriría el teclado. */
    panel.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
      el.close();
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, []);

  const place = (dy: number) => {
    const el = panel.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = `translateY(${dy}px)`;
    if (scrim.current) {
      scrim.current.style.transition = 'none';
      scrim.current.style.opacity = String(1 - Math.max(0, dy) / el.offsetHeight);
    }
  };

  const settle = (to: number, velocity: number, done?: () => void) => {
    const el = panel.current;
    const from = drag.current?.dy ?? 0;
    if (!el) return;
    const finish = () => {
      if (done) done();
      else {
        el.style.transition = '';
        el.style.transform = '';
        if (scrim.current) scrim.current.style.cssText = '';
      }
    };
    if (prefersReduced()) return finish();
    const { values, duration } = spring(from, to, { velocity, damping: to === 0 ? 0.86 : 1, response: 0.32 });
    const h = el.offsetHeight;
    const movement = el.animate(values.map((y) => ({ transform: `translateY(${y}px)` })), { duration, fill: 'forwards' });
    springMotion.current = [movement];
    if (scrim.current) {
      springMotion.current.push(
        scrim.current.animate(values.map((y) => ({ opacity: 1 - Math.max(0, y) / h })), { duration, fill: 'forwards' }),
      );
    }
    movement.onfinish = () => {
      finish();
      if (!done) {
        springMotion.current.forEach((animation) => animation.cancel());
        springMotion.current = [];
      }
    };
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    /* Un segundo dedo no puede quitarle la hoja al primero. */
    if (drag.current || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const el = panel.current;
    if (!el) return;
    // Si aún está entrando o volviendo, agarrarla donde se ve ahora.
    const dy = el.getBoundingClientRect().bottom - (dialog.current?.getBoundingClientRect().bottom ?? window.innerHeight);
    springMotion.current.forEach((animation) => animation.cancel());
    springMotion.current = [];
    place(dy);
    drag.current = { id: e.pointerId, y: e.clientY - dy, at: e.timeStamp, dy, v: 0 };
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const h = panel.current?.offsetHeight ?? 1;
    if (!d || d.id !== e.pointerId) return;
    const raw = e.clientY - d.y;
    const dy = raw < 0 ? rubberband(raw, h) : raw;
    const dt = Math.max(1, e.timeStamp - d.at);
    d.v = 0.7 * (((dy - d.dy) / dt) * 1000) + 0.3 * d.v;
    d.dy = dy;
    d.at = e.timeStamp;
    place(dy);
  };

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    /* Parado un momento antes de soltar ya no hay impulso que heredar. */
    const v = e.timeStamp - d.at > 80 ? 0 : d.v;
    const h = panel.current?.offsetHeight ?? 1;
    const away = e.type !== 'pointercancel' && d.dy + project(v) > h * 0.5 && v >= 0;
    settle(away ? h : 0, v, away ? onClose : undefined);
    drag.current = null;
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title ? titleId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      data-shown={shown}
      /* `clip` y no `hidden`: al dar el foco, el navegador desplazaría la hoja por dentro. */
      className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-end justify-center overflow-clip bg-transparent p-0"
    >
      <div ref={scrim} className="sheet-scrim absolute inset-0" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        tabIndex={-1}
        className="sheet-panel relative flex max-h-[88dvh] w-full min-w-0 max-w-lg flex-col rounded-t-2xl bg-paper text-ink shadow-float outline-none"
      >
        <div
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className="shrink-0 touch-none select-none px-5 pb-3 pt-2.5"
        >
          <span className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line-strong" aria-hidden />
          <div className="flex min-h-[2.75rem] items-center justify-between gap-3">
            <h2 id={titleId} className="min-w-0 text-title-lg font-semibold">
              {title}
            </h2>
            <IconButton icon="cerrar" label="Cerrar" onClick={onClose} className="-mr-3" iconClass="h-4 w-4" />
          </div>
        </div>
        <div className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5', footer ? 'pb-3' : 'safe-bottom')}>
          {children}
        </div>
        {footer && <div className="safe-bottom shrink-0 px-5 pt-3">{footer}</div>}
      </div>
    </dialog>
  );
}

/** Pregunta con dos salidas, para lo que de verdad no tiene vuelta atrás. */
export function Confirm({
  open,
  title,
  body,
  yes,
  onYes,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  yes: string;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="pressable h-12 rounded-lg bg-sunken text-body font-semibold text-ink">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onYes}
            className="pressable h-12 rounded-lg bg-bad-wash text-body font-semibold text-bad-ink"
          >
            {yes}
          </button>
        </div>
      }
    >
      <p className="text-body text-ink-muted">{body}</p>
    </Sheet>
  );
}
