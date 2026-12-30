import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePresence } from '../lib/motion';
import { dismissToast, getToast, subscribeToast, type ToastItem } from '../lib/toast';

const PLAIN_MS = 2600;
/** Con botón hay que darle tiempo a leerlo y a decidir. */
const ACTION_MS = 7000;

export function Toaster() {
  const item = useSyncExternalStore(subscribeToast, getToast, getToast);
  const { mounted, shown } = usePresence(!!item, 180);
  const last = useRef<ToastItem | null>(null);
  if (item) last.current = item;
  const kept = last.current;

  useEffect(() => {
    if (!item) return;
    let left = item.action ? ACTION_MS : PLAIN_MS;
    let from = Date.now();
    let id = setTimeout(() => dismissToast(item.id), left);
    /* Con la app en segundo plano el aviso espera: nadie lo está viendo. */
    const onVisible = () => {
      clearTimeout(id);
      if (document.visibilityState === 'hidden') left -= Date.now() - from;
      else {
        from = Date.now();
        id = setTimeout(() => dismissToast(item.id), left);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [item]);

  if (!mounted || !kept) return null;
  const { action } = kept;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-toast flex justify-center px-5"
      style={{ bottom: 'calc(var(--bottom-bar) + env(safe-area-inset-bottom) + 0.75rem)' }}
    >
      <div
        role="status"
        data-shown={shown}
        className="pop pointer-events-auto flex min-h-[2.75rem] max-w-md items-center gap-1 rounded-lg bg-ink pl-4 pr-4 text-caption font-medium text-paper shadow-float"
      >
        <span className="py-2.5">{kept.text}</span>
        {action && (
          <button
            type="button"
            onClick={() => {
              dismissToast(kept.id);
              action.run();
            }}
            className="pressable -mr-2.5 h-9 shrink-0 rounded-md px-2.5 font-semibold underline decoration-paper/40 underline-offset-4"
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}
