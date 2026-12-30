import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { arrive } from './screens/later';
import { restoreDemo } from './lib/demo';
import { settleSnapshots } from './lib/storage';
import { registerUpdates } from './lib/updates';
import './index.css';

/* Antes del primer pintado: si se estaba viendo el ejemplo y se ha recargado,
   volver a ponerlo sin que se asome la app vacía por el camino. */
restoreDemo();

const root = document.getElementById('root');
if (root) {
  const render = () => createRoot(root).render(<StrictMode><App /></StrictMode>);
  // Al recargar un entreno o abrir un enlace directo, montar la pantalla
  // cuando esté lista evita el hueco de Suspense en el primer pintado.
  const loading = arrive(window.location.hash.slice(1));
  if (loading) loading.then(render, render);
  else render();
}

/* Si se acaba de traer el histórico de la versión anterior, guardar aparte una
   copia de cómo estaba. */
settleSnapshots();
registerUpdates();
