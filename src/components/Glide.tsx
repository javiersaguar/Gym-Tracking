import { Component, createContext, createRef, useContext, type AnimationEvent, type ReactNode } from 'react';
import { prefersReduced } from '../lib/motion';

/* ────────────────────────────────────────────────────────────────────────────
 * Lo que cambia de sitio, se desliza
 *
 * Al marcar una serie se cierra su fila y se abre la siguiente; al tocar un
 * entreno del registro se despliega entero. Lo de debajo saltaría a su sitio
 * nuevo y habría que volver a buscarlo con la vista.
 *
 * No se anima el alto de nada: la página se coloca a la primera como va a
 * quedar, y cada pieza se trae desde donde estaba con `transform`. Así lo que
 * hay que tocar ya está en su sitio, y si llega otro cambio a mitad de camino
 * cada pieza sale de donde se la ve.
 *
 * Se deslizan las piezas con `data-glide`. Lo que aparece nuevo entre ellas
 * lleva la clase `unfold`, que lo descubre al mismo ritmo, y lo que se quita
 * con `data-leave` se funde mientras las demás le pasan por encima.
 * ──────────────────────────────────────────────────────────────────────── */

const MOVE: KeyframeAnimationOptions = { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
const LEAVE: KeyframeAnimationOptions = { duration: 140, easing: 'ease', fill: 'forwards' };

const running = new WeakMap<Element, Animation>();

type Spots = Map<HTMLElement, DOMRect>;

type Props = {
  className?: string;
  /** La pieza que se acaba de tocar, que se queda quieta bajo el dedo. Cuenta
   *  cada vez que llega un objeto nuevo, aunque sea la misma pieza. */
  still?: { id: string } | null;
  children: ReactNode;
};

const Nudge = createContext<() => void>(() => {});

/** Para lo que se despliega con su propio estado: hay que llamarla en el mismo
 *  toque, y así la lista sabe que va a cambiar de alto. */
export const useGlide = () => useContext(Nudge);

/** Al cambiar una pieza de orden, el navegador la vuelve a insertar y todo lo
 *  que entró en ella con una animación empezaría de nuevo. */
function onlyOnce(e: AnimationEvent) {
  if (e.animationName === 'enter' || e.animationName === 'unfold') (e.target as HTMLElement).style.animation = 'none';
}

export class Glide extends Component<Props> {
  private readonly box = createRef<HTMLDivElement>();
  private readonly nudge = () => this.forceUpdate();

  private spots(which: string): Spots {
    const found: Spots = new Map();
    this.box.current?.querySelectorAll<HTMLElement>(which).forEach((el) => found.set(el, el.getBoundingClientRect()));
    return found;
  }

  override getSnapshotBeforeUpdate(): Spots {
    return this.spots('[data-glide], [data-leave]');
  }

  override componentDidUpdate(prev: Props, _state: unknown, before: Spots) {
    before.forEach((_, el) => running.get(el)?.cancel());

    const { still } = this.props;
    let shift = 0;
    if (still && still !== prev.still) {
      const held = [...before.keys()].find((el) => el.dataset.glide === still.id && el.isConnected);
      if (held) shift = held.getBoundingClientRect().top - (before.get(held)?.top ?? 0);
      if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
    }
    if (prefersReduced()) return;

    const after = this.spots('[data-glide]');
    const screen = window.innerHeight;
    const hidden = (s: DOMRect) => s.bottom < 0 || s.top > screen;
    // Si la página se ha movido por debajo, lo que se va quedaría encima de otra cosa.
    if (Math.abs(shift) < 1) {
      before.forEach((was, el) => {
        if (!el.isConnected && el.hasAttribute('data-leave') && !hidden(was)) this.bow(el, was);
      });
    }
    const moved = (el: HTMLElement) => (before.get(el)?.top ?? 0) - (after.get(el)?.top ?? 0);

    after.forEach((now, el) => {
      const was = before.get(el);
      // Lo que no se ve ni antes ni después no merece una capa en la GPU.
      if (!was || (hidden(was) && hidden(now))) return;
      // Dentro de una pieza que ya se desliza, solo lo que se mueva de más.
      const outer = el.parentElement?.closest<HTMLElement>('[data-glide]');
      const by = moved(el) - (outer && before.has(outer) ? moved(outer) : 0);
      if (Math.abs(by) < 1) return;
      const from = Math.max(-screen, Math.min(screen, by));
      running.set(el, el.animate({ transform: [`translateY(${from}px)`, 'none'] }, MOVE));
    });
  }

  /** React ya ha soltado la pieza: se vuelve a poner donde estaba, fuera de la
   *  página y por debajo de las demás, lo que tarda en fundirse. */
  private bow(el: HTMLElement, was: DOMRect) {
    const box = this.box.current;
    if (!box) return;
    const frame = box.getBoundingClientRect();
    el.inert = true;
    el.style.cssText = `position:absolute;animation:none;top:${was.top - frame.top}px;left:${was.left - frame.left}px;width:${was.width}px`;
    box.prepend(el);
    el.animate({ opacity: [1, 0] }, LEAVE).finished.finally(() => el.remove());
  }

  override render() {
    const { className, children } = this.props;
    return (
      <Nudge value={this.nudge}>
        <div
          ref={this.box}
          className={className}
          style={{ position: 'relative', overflowAnchor: 'none' }}
          onAnimationEnd={onlyOnce}
        >
          {children}
        </div>
      </Nudge>
    );
  }
}
