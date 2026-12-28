import type { HandleClientError } from '@sveltejs/kit';
import {
  installBrowserErrorReporting,
  reportIncident,
  shouldReportRenderError
} from '$lib/utils/services/audit/report-incident';

// Errores sueltos y promesas rechazadas sin `catch`. El `handleError` de abajo
// cubre los de navegación y renderizado; esto cubre el resto.
//
// Va acá y no en un componente a propósito: la auditoría propia es lo ÚNICO que
// se entera de que una pantalla se rompió. No hay un servicio externo de errores.
installBrowserErrorReporting();

/**
 * Errores que SvelteKit atrapa en el navegador: los que tira un `load` y los del
 * renderizado de una página.
 *
 * El `console.error` es a mano porque definir este handler REEMPLAZA al de
 * SvelteKit, que es el que escribe en la consola. Sin esa línea, un error de
 * pantalla dejaría de verse mientras se desarrolla.
 */
export const handleError: HandleClientError = ({ error, event, status, message }) => {
  console.error('[handleError]', status, event.url.pathname, error);

  // Un 404 no es una falla de la aplicacion; ver shouldReportRenderError.
  if (!shouldReportRenderError(status)) return;

  reportIncident({
    kind: 'FRONTEND_ERROR',
    message: error instanceof Error ? error.message : (message ?? 'Error al dibujar la pantalla'),
    stack: error instanceof Error ? error.stack : undefined,
    status,
    route: event.url.pathname,
    metadata: {
      origin: 'sveltekit.handleError',
      // Qué ruta de SvelteKit estaba resolviendo. Dice el archivo del repo donde
      // buscar, que es lo primero que se necesita.
      routeId: event.route.id
    }
  });
};
