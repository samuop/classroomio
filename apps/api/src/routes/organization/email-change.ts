import { zValidator } from '@hono/zod-validator';
import { ZChangeAudienceEmail, ZChangeAudienceEmailParam, ZEmailChangeToken } from '@cio/utils/validation/organization';

import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import {
  confirmarCambioDeCorreo,
  pedirCambioDeCorreo,
  verCambioDeCorreo
} from '@api/services/organization/email-change';
import { anotarAuditoria } from '@api/utils/audit-detail';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { extractClientIp } from '@api/utils/redis/key-generators';

const confirmRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  message: 'Demasiados intentos. Esperá un minuto y probá de nuevo.',
  keyGenerator: (c) => `email_change:${extractClientIp(c)}`
});

/**
 * El correo de un alumno que perdió la casilla. Lo pide un administrador y lo
 * confirma la persona, sin sesión, con el enlace que llega al correo nuevo. El
 * secreto va en el cuerpo y no en la dirección: las direcciones se registran.
 */
export const emailChangeRouter = new Hono()
  /** POST /email-change/request/:memberId — el administrador lo pide. */
  .post(
    '/request/:memberId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZChangeAudienceEmailParam),
    zValidator('json', ZChangeAudienceEmail),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const user = c.get('user')!;
        const { memberId } = c.req.valid('param');
        const { email } = c.req.valid('json');

        const data = await pedirCambioDeCorreo(orgId, memberId, email, {
          id: user.id,
          // El rol global viene en la sesión, pero los tipos de la librería no lo declaran.
          role: (user as { role?: string | null }).role,
          orgRoles: c.get('orgRoles') ?? {}
        });
        anotarAuditoria(c, { metadata: { de: data.from, a: data.to } });

        return c.json({ success: true as const, data }, 200);
      } catch (error) {
        return handleError(c, error, 'No se pudo pedir el cambio de correo');
      }
    }
  )

  /** POST /email-change/preview — qué va a cambiar, para mostrarlo antes de confirmar. */
  .post('/preview', confirmRateLimit, zValidator('json', ZEmailChangeToken), async (c) => {
    try {
      return c.json({ success: true as const, data: await verCambioDeCorreo(c.req.valid('json').token) }, 200);
    } catch (error) {
      return handleError(c, error, 'No se pudo leer el enlace');
    }
  })

  /** POST /email-change/confirm — la persona lo confirma. */
  .post('/confirm', confirmRateLimit, zValidator('json', ZEmailChangeToken), async (c) => {
    try {
      const { userId, pedido } = await confirmarCambioDeCorreo(c.req.valid('json').token);
      // Sin sesión: quien actuó es quien tiene la casilla nueva.
      anotarAuditoria(c, {
        actor: pedido.to,
        orgId: pedido.orgId,
        entity: 'User',
        entityId: userId,
        metadata: { de: pedido.from, a: pedido.to, pedidoPor: pedido.requestedBy }
      });

      return c.json({ success: true as const, data: { email: pedido.to } }, 200);
    } catch (error) {
      return handleError(c, error, 'No se pudo cambiar el correo');
    }
  });
