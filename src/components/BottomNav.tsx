import { haptic } from '../lib/hooks';
import { Mark } from './Wordmark';
import { Icon, type IconName } from './icons';
import { IconButton, cx } from './ui';

export type NavItem = { path: string; label: string; icon: IconName };

export const NAV: NavItem[] = [
  { path: '/hoy', label: 'Hoy', icon: 'hoy' },
  { path: '/progreso', label: 'Progreso', icon: 'progreso' },
  { path: '/registro', label: 'Registro', icon: 'registro' },
  { path: '/historial', label: 'Análisis', icon: 'analisis' },
  { path: '/rutina', label: 'Rutina', icon: 'rutina' },
];

/**
 * Barra superior de las pantallas internas. La marca es el camino de vuelta a
 * la portada: sin ella, entrar en una sección sería un callejón sin salida.
 */
export function TopBar({
  onHome,
  title,
  onSettings,
}: {
  onHome: () => void;
  title?: string;
  onSettings?: () => void;
}) {
  return (
    <div className="bar safe-top sticky top-0 z-bar -mx-5 mb-5 px-5 pb-1">
      <div className="flex h-11 items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            haptic(8);
            onHome();
          }}
          aria-label="Volver a la portada"
          className="pressable -ml-2 flex h-11 items-center gap-1.5 rounded-lg px-2 text-ink-faint hover:text-ink"
        >
          <Icon name="atras" className="h-3.5 w-3.5" />
          <Mark className="h-[18px] w-[18px] text-accent" />
        </button>
        {title && <span className="bar-title truncate text-caption font-semibold text-ink-muted">{title}</span>}
        {onSettings ? (
          <IconButton icon="ajustes" label="Ajustes" onClick={onSettings} className="-mr-3 text-ink-faint" />
        ) : (
          <span className="w-9" />
        )}
      </div>
    </div>
  );
}

/**
 * Barra inferior. Los nombres son concretos («Progreso», «Rutina») y no
 * paraguas vagos: así se sabe qué hay detrás sin entrar.
 */
export function BottomNav({
  path,
  onNavigate,
  hidden,
}: {
  path: string;
  onNavigate: (to: string) => void;
  hidden?: boolean;
}) {
  const at = NAV.findIndex((n) => n.path === path);
  return (
    <nav
      className="bar bar-bottom fixed inset-x-0 bottom-0 z-dock transition-transform duration-panel ease-out"
      style={hidden ? { transform: 'translateY(130%)' } : undefined}
      inert={hidden}
    >
      <div className="safe-bottom mx-auto max-w-lg px-3 pt-1">
        <ul className="relative grid grid-cols-5">
          {/* Una pastilla que se desliza de una pestaña a otra: dice dónde
              estás y desde dónde vienes. */}
          <span
            aria-hidden
            className="glide pointer-events-none absolute left-0 top-1 flex w-1/5 justify-center"
            style={{ transform: `translateX(${Math.max(0, at) * 100}%)`, opacity: at < 0 ? 0 : 1 }}
          >
            <span className="h-8 w-14 rounded-full bg-accent-wash" />
          </span>
          {NAV.map((item, i) => {
            const active = i === at;
            return (
              <li key={item.path}>
                <button
                  type="button"
                  onClick={() => {
                    if (active) {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                      return;
                    }
                    haptic(8);
                    onNavigate(item.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={cx(
                    'relative flex w-full flex-col items-center gap-1 rounded-lg pb-1 pt-1 transition-colors duration-pop',
                    active ? 'text-accent-deep' : 'text-ink-faint hover:text-ink-muted',
                  )}
                >
                  <span className="grid h-8 place-items-center">
                    <Icon name={item.icon} className="h-[22px] w-[22px]" />
                  </span>
                  <span className="text-[0.6875rem] font-semibold leading-none">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
