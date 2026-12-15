import * as schema from '@db/schema';
import type { BetterAuthPlugin } from 'better-auth';
import { createAuthEndpoint } from 'better-auth/api';
// Session cookie helper: runtime accepts (ctx, { session, user }), typings show 1 arg
import { setSessionCookie as _setSessionCookie } from 'better-auth/cookies';

const setSessionCookie = _setSessionCookie as (
  ctx: unknown,
  data: { session: Record<string, unknown>; user: Record<string, unknown> }
) => Promise<void>;

import { eq } from 'drizzle-orm';

import { db } from '@db/drizzle';
import { avisarIngreso } from '../audit-bridge';
import { canjearCodigoDeEntrada, configDelPuente, destinoSeguro } from '../rrhh-handoff';

const SESSION_EXPIRES_IN_SEC = 60 * 60 * 24 * 7; // 7 days

/** Adónde va quien llega con un código que no sirve: a entrar a mano, con un aviso. */
const SIN_ENTRADA = '/login?entrada=vencida';

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * `GET /api/auth/rrhh-handoff?code=…&redirect=/…`: el navegador llega acá desde
 * RRHH con un código de un solo uso, y sale con la sesión abierta.
 *
 * El código lo pidió RRHH de servidor a servidor (ver `rrhh-handoff.ts` y la
 * ruta interna de la API). Si no sirve —venció, ya se usó, no existe— no se
 * dice por qué: se manda a la pantalla de ingreso, donde la persona entra con
 * su contraseña como siempre.
 */
export function rrhhHandoff(): BetterAuthPlugin {
  return {
    id: 'rrhh-handoff',
    endpoints: {
      rrhhHandoff: createAuthEndpoint('/rrhh-handoff', { method: 'GET' }, async (c) => {
        // Sin la configuración del `.env`, la entrada no existe.
        if (!configDelPuente()) {
          return c.json({ error: 'Not found' }, { status: 404 });
        }

        const url = new URL(c.request?.url ?? '', 'http://localhost');
        const destino = destinoSeguro(url.searchParams.get('redirect'));
        const canje = await canjearCodigoDeEntrada(url.searchParams.get('code') ?? '');

        if (!canje) {
          return c.redirect(SIN_ENTRADA);
        }

        const [user] = await db.select().from(schema.user).where(eq(schema.user.id, canje.userId)).limit(1);

        if (!user) {
          return c.redirect(SIN_ENTRADA);
        }

        const now = new Date();
        const [sessionRow] = await db
          .insert(schema.session)
          .values({
            userId: user.id,
            token: generateToken(),
            expiresAt: new Date(now.getTime() + SESSION_EXPIRES_IN_SEC * 1000),
            createdAt: now,
            updatedAt: now
          })
          .returning();

        if (!sessionRow) {
          return c.json({ error: 'Failed to create session' }, { status: 500 });
        }

        await setSessionCookie(c, {
          session: {
            id: sessionRow.id,
            userId: sessionRow.userId,
            token: sessionRow.token,
            expiresAt: sessionRow.expiresAt,
            createdAt: sessionRow.createdAt,
            updatedAt: sessionRow.updatedAt,
            ipAddress: sessionRow.ipAddress ?? undefined,
            userAgent: sessionRow.userAgent ?? undefined
          },
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            emailVerified: user.emailVerified,
            image: user.image ?? null,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
          }
        });

        // La sesión se crea a mano, sin pasar por los ganchos de Better Auth:
        // sin este aviso la auditoría no sabría que entró, ni desde dónde.
        avisarIngreso({
          tipo: 'sesion-creada',
          ruta: '/rrhh-handoff',
          metodo: 'GET',
          headers: c.headers ?? c.request?.headers ?? null,
          sesion: { id: sessionRow.id, userId: sessionRow.userId }
        });

        return c.redirect(destino);
      })
    }
  };
}
