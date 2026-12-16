import * as z from 'zod';
import type { Context } from 'hono';

import { Hono } from '@api/utils/hono';
import { handleError } from '@api/utils/errors';
import {
  HandoffError,
  configDelPuente,
  destinoSeguro,
  emitirCodigoDeEntrada,
  organizacionesDelPuente,
  secretoValido,
  type ConfigDelPuente
} from '@cio/db/auth/rrhh-handoff';

const ZPedidoDeEntrada = z.object({
  email: z.string().trim().email().max(254),
  /** Adónde va en el Campus después de entrar. Sólo una ruta de este sitio. */
  redirect: z.string().max(500).optional()
});

/**
 * La puerta de las rutas de RRHH: con un secreto propio (`RRHH_HANDOFF_SECRET`,
 * del `.env`) y no con la clave de las demás rutas internas: si se filtrara, sólo
 * abre estas, y sólo para las empresas que habilita `RRHH_HANDOFF_ORG_IDS`. Sin
 * las dos variables las rutas no existen (404). Ver `@cio/db/auth/rrhh-handoff`.
 */
function puerta(c: Context): { config: ConfigDelPuente } | { respuesta: Response } {
  const config = configDelPuente();

  if (!config) {
    return { respuesta: c.json({ success: false, error: 'Not found' }, 404) };
  }

  const autorizacion = c.req.header('authorization') ?? '';
  const secreto = autorizacion.startsWith('Bearer ') ? autorizacion.slice('Bearer '.length) : null;

  if (!secretoValido(secreto, config)) {
    return { respuesta: c.json({ success: false, error: 'Unauthorized' }, 401) };
  }

  return { config };
}

export const internalRrhhRouter = new Hono()
  /**
   * `POST /internal/rrhh/handoff`: la plataforma de RRHH pide, de servidor a
   * servidor, el código para que una persona entre al Campus sin contraseña.
   *
   * Devuelve la ruta a la que va el navegador, sin el sitio: la dirección pública
   * del Campus la pone RRHH desde su propio `.env`.
   */
  .post('/handoff', async (c) => {
    const abierta = puerta(c);
    if ('respuesta' in abierta) return abierta.respuesta;

    const pedido = ZPedidoDeEntrada.safeParse(await c.req.json().catch(() => null));

    if (!pedido.success) {
      return c.json({ success: false, error: 'Invalid request' }, 400);
    }

    try {
      const { codigo, venceAt } = await emitirCodigoDeEntrada(pedido.data.email, abierta.config);
      const destino = destinoSeguro(pedido.data.redirect);
      const path = `/api/auth/rrhh-handoff?code=${encodeURIComponent(codigo)}&redirect=${encodeURIComponent(destino)}`;

      return c.json({ success: true, data: { path, expiresAt: venceAt.toISOString() } }, 200);
    } catch (error) {
      if (error instanceof HandoffError) {
        return c.json({ success: false, error: error.message, code: error.code }, error.statusCode);
      }

      return handleError(c, error, 'Failed to create the entry code');
    }
  })
  /**
   * `GET /internal/rrhh/organizations`: las empresas que RRHH puede conectar (la
   * consultora y sus empresas hijas que no se dieron de baja). Conectar una
   * empresa de RRHH es elegir una de estas: después habla con la API pública con
   * el mismo secreto y el id de la empresa.
   */
  .get('/organizations', async (c) => {
    const abierta = puerta(c);
    if ('respuesta' in abierta) return abierta.respuesta;

    try {
      const organizaciones = await organizacionesDelPuente(abierta.config);
      return c.json({ success: true, data: organizaciones }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list the organizations');
    }
  });
