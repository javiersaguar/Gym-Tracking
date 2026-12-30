import { Component, type ReactNode, useSyncExternalStore } from 'react';
import { useSaveFailed } from '../lib/hooks';
import { usePresence } from '../lib/motion';
import { exportJson } from '../lib/storage';
import { dismissUpdate, pendingUpdate, subscribeUpdate } from '../lib/updates';
import { Button, IconButton } from './ui';

/**
 * Aviso permanente mientras se mira el ejemplo. Va en todas las pantallas: tiene
 * que quedar claro en todo momento que esos entrenos no son tuyos, y poder salir
 * sin buscar.
 */
export function DemoBanner({ onExit }: { onExit: () => void }) {
  return (
    <div className="safe-top sticky top-0 z-bar -mx-5 flex items-center gap-3 bg-accent-wash px-5 pb-1.5">
      <p className="min-w-0 flex-1 text-caption text-ink">
        <span className="font-semibold">Datos de ejemplo.</span> Los tuyos siguen guardados.
      </p>
      <Button size="sm" variant="quiet" onClick={onExit} className="-mr-3 text-accent-deep">
        Salir
      </Button>
    </div>
  );
}

/**
 * Hay una versión nueva descargada y esperando. No se pone sola con la app
 * abierta: recargar a mitad de un entreno sería perder el hilo.
 */
export function UpdateBanner() {
  const apply = useSyncExternalStore(subscribeUpdate, pendingUpdate, () => null);
  const { mounted, shown } = usePresence(!!apply, 180);
  if (!mounted) return null;

  return (
    <div className="safe-top pointer-events-none fixed inset-x-0 top-0 z-banner flex justify-center px-4">
      <div
        role="status"
        data-shown={shown}
        data-from="arriba"
        className="pop pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-xl border border-line bg-paper py-2 pl-4 pr-1.5 shadow-float"
      >
        <p className="min-w-0 flex-1 text-caption text-ink-muted">
          <span className="block font-semibold text-ink">Hay una versión nueva</span>
          Tus datos se quedan como están.
        </p>
        <Button size="sm" variant="primary" onClick={() => apply?.()}>
          Actualizar
        </Button>
        <IconButton icon="cerrar" label="Ahora no" iconClass="h-3.5 w-3.5" onClick={dismissUpdate} />
      </div>
    </div>
  );
}

/** El navegador no ha dejado escribir en el disco. Es lo único que de verdad
 *  puede perder datos, así que se dice y se ofrece sacarlos. */
export function SaveBanner() {
  const failed = useSaveFailed();
  if (!failed) return null;
  return (
    <div role="alert" className="-mx-5 flex items-center gap-3 bg-bad-wash px-5 py-3 text-bad-ink">
      <p className="min-w-0 flex-1 text-caption">
        <span className="font-semibold">No se ha podido guardar.</span> El móvil está sin espacio. Descarga una copia antes de
        cerrar la app.
      </p>
      <Button size="sm" variant="outline" onClick={() => download(exportJson(), 'gym-tracking.json')}>
        Descargar
      </Button>
    </div>
  );
}

export function download(text: string, name: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Si una pantalla se rompe, que no se lleve la app por delante ni deje la
 * pantalla en blanco: los datos están en el disco y se pueden sacar.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(prev: { resetKey: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="py-12">
        <h1 className="font-display text-display">Esta pantalla ha fallado</h1>
        <p className="mt-3 text-body text-ink-muted">
          Tus entrenos están guardados. Vuelve a cargar la app y, si sigue pasando, descarga una copia.
        </p>
        <div className="mt-6 flex gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Volver a cargar
          </Button>
          <Button onClick={() => download(exportJson(), 'gym-tracking.json')}>Descargar copia</Button>
        </div>
      </div>
    );
  }
}
