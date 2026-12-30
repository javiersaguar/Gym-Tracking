import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BottomNav, NAV, TopBar } from './components/BottomNav';
import { Toaster } from './components/Toaster';
import { DemoBanner, ErrorBoundary, SaveBanner, UpdateBanner } from './components/banners';
import { Button, Empty } from './components/ui';
import { startSession } from './lib/actions';
import { cx } from './lib/cx';
import { stopDemo } from './lib/demo';
import { useRoute, useStore } from './lib/hooks';
import { isDemo } from './lib/storage';
import { applyTheme } from './lib/theme';
import { Hoy } from './screens/Hoy';
import { Portada } from './screens/Portada';
import { Ajustes, Entreno, Historial, Progreso, Registro, Resumen, Rutina, arrive, fetchAhead } from './screens/later';

/** Título de la barra superior. La portada y el entreno tienen la suya. */
const TITLES: Record<string, string> = {
  '/hoy': 'Hoy',
  '/progreso': 'Progreso',
  '/registro': 'Registro',
  '/historial': 'Análisis',
  '/rutina': 'Rutina',
  '/ajustes': 'Ajustes',
};

/** Orden de las pantallas de izquierda a derecha y de fuera adentro: lo que
 *  entra lo hace desde el lado en el que está. */
function depth(path: string): number {
  if (path === '/') return -1;
  const tab = NAV.findIndex((n) => n.path === path);
  return tab >= 0 ? tab : 10;
}

export default function App() {
  const store = useStore();
  const [path, navigate] = useRoute(arrive);
  /* La sesión que se acaba de cerrar: su resumen se enseña como cierre y vuelve
     a la portada en vez de al historial. */
  const [justFinished, setJustFinished] = useState<string | null>(null);
  const goHome = useCallback(() => navigate('/'), [navigate]);

  useEffect(() => applyTheme(store.settings.theme), [store.settings.theme]);
  useEffect(() => void fetchAhead(), []);

  const previous = useRef({ path, side: 0 });
  if (previous.current.path !== path) {
    previous.current = { path, side: Math.sign(depth(path) - depth(previous.current.path)) };
  }

  const start = useCallback(
    (dayId: string) => {
      startSession(dayId);
      navigate('/entreno');
    },
    [navigate],
  );

  const sessionId = /^\/sesion\/(.+)$/.exec(path)?.[1];
  const isPortada = path === '/';
  const isEntreno = path === '/entreno';
  /* La portada y el entreno ocupan la pantalla entera: una es el vestíbulo y
     el otro pide todo el sitio para las cifras. */
  const bare = isPortada || isEntreno;

  const screen = (() => {
    if (isPortada) return <Portada store={store} onStart={start} onNavigate={navigate} />;

    if (isEntreno) {
      return store.active ? (
        <Entreno
          store={store}
          active={store.active}
          onFinished={(id) => {
            setJustFinished(id);
            navigate(`/sesion/${id}`, true);
          }}
          onExit={goHome}
        />
      ) : (
        <div className="safe-top">
          <Empty
            title="No hay ningún entreno abierto"
            body="Vuelve a la portada y elige el día que toca."
            action={
              <Button variant="primary" onClick={goHome}>
                Ir a la portada
              </Button>
            }
          />
        </div>
      );
    }

    if (sessionId) {
      const session = store.sessions.find((s) => s.id === sessionId);
      return session ? (
        <Resumen
          store={store}
          session={session}
          fresh={justFinished === sessionId}
          onNavigate={(to) => {
            setJustFinished(null);
            navigate(to);
          }}
          onDeleted={() => navigate('/historial')}
        />
      ) : (
        <Empty
          title="Esa sesión ya no existe"
          body="Puede que la hayas borrado desde el análisis."
          action={<Button onClick={() => navigate('/historial')}>Ver todas</Button>}
        />
      );
    }

    switch (path) {
      case '/hoy':
        return <Hoy store={store} onStart={start} onResume={() => navigate('/entreno')} onNavigate={navigate} />;
      case '/progreso':
        return <Progreso store={store} onSession={(id) => navigate(`/sesion/${id}`)} onStart={() => navigate('/hoy')} />;
      case '/registro':
        return <Registro store={store} onStart={() => navigate('/hoy')} />;
      case '/historial':
        return <Historial store={store} onOpen={(id) => navigate(`/sesion/${id}`)} onStart={() => navigate('/hoy')} />;
      case '/rutina':
        return <Rutina store={store} onStart={start} onNavigate={navigate} />;
      case '/ajustes':
        return <Ajustes store={store} />;
      default:
        return (
          <Empty
            title="Por aquí no hay nada"
            body="La dirección no corresponde a ninguna pantalla de la app."
            action={
              <Button variant="primary" onClick={goHome}>
                Ir a la portada
              </Button>
            }
          />
        );
    }
  })();

  return (
    <div
      className={cx('mx-auto min-h-[100dvh] max-w-lg px-5', bare ? '' : 'pb-28')}
      style={{ '--bottom-bar': isEntreno ? '10.5rem' : isPortada ? '0.5rem' : '4.5rem' } as React.CSSProperties}
    >
      {isDemo() && <DemoBanner onExit={() => {
        stopDemo();
        goHome();
      }} />}
      {!bare && (
        <TopBar
          onHome={goHome}
          title={TITLES[path] ?? (sessionId ? 'Análisis' : undefined)}
          onSettings={path === '/ajustes' ? undefined : () => navigate('/ajustes')}
        />
      )}
      <SaveBanner />

      <main
        key={path}
        className={previous.current.side ? 'enter' : undefined}
        style={{ '--enter-x': `${previous.current.side * 14}px`, '--enter-y': '0px' } as React.CSSProperties}
      >
        <ErrorBoundary resetKey={path}>
          <Suspense fallback={null}>{screen}</Suspense>
        </ErrorBoundary>
      </main>

      <BottomNav path={path} onNavigate={navigate} hidden={bare} />
      <Toaster />
      {/* En mitad de un entreno no se ofrece: espera a que lo termines. */}
      {!isEntreno && <UpdateBanner />}
    </div>
  );
}
