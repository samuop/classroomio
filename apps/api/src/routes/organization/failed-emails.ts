import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';

import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { correosFallidosService, darPorVistoCorreoFallidoService } from '@api/services/organization/failed-emails';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

/** El rol global viene en la sesión, pero los tipos de la librería de ingreso no lo declaran. */
const rolDe = (user: unknown) => (user as { role?: string | null } | null)?.role;

export const failedEmailsRouter = new Hono()
  /** GET /organization/failed-emails — los correos que no llegaron, para la campana. */
  .get('/', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const data = await correosFallidosService(c.req.header('cio-org-id')!, rolDe(c.get('user')));

      return c.json({ success: true as const, data });
    } catch (error) {
      return handleError(c, error, 'No se pudieron cargar los correos que no llegaron');
    }
  })

  /** POST /organization/failed-emails/:id/dismiss — «listo, ya lo vi». */
  .post(
    '/:id/dismiss',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', z.object({ id: z.uuid() })),
    async (c) => {
      try {
        const { id } = c.req.valid('param');
        await darPorVistoCorreoFallidoService(id, c.req.header('cio-org-id')!, rolDe(c.get('user')));

        return c.json({ success: true as const, data: { id } });
      } catch (error) {
        return handleError(c, error, 'No se pudo descartar el aviso');
      }
    }
  );
