import type { Context, Next } from 'hono';
import type { TOrganizationApiKey } from '@db/types';

import {
  actorDelPuente,
  configDelPuente,
  organizacionDelPuente,
  secretoValido
} from '@cio/db/auth/rrhh-handoff';
import { ErrorCodes } from '@api/utils/errors';
import { automationKeyMiddleware } from './automation-key';

/** El encabezado con que RRHH dice de qué empresa habla. */
export const RRHH_ORGANIZATION_HEADER = 'X-Organization-Id';

/**
 * Lo que las rutas ven cuando entra RRHH: lo mismo que con una clave de la empresa
 * con los permisos de la API pública, y nada más. No es una fila de la base: no
 * se puede revocar ni se marca su último uso. Se apaga sacando el secreto del `.env`.
 */
function llaveDelPuente(organizationId: string, actorId: string): TOrganizationApiKey {
  return {
    id: 'rrhh-bridge',
    organizationId,
    createdByProfileId: actorId,
    type: 'api',
    label: 'RRHH',
    secretPrefix: '',
    secretHash: '',
    scopes: ['public_api:*'],
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString()
  } as TOrganizationApiKey;
}

/**
 * La puerta de la API pública (`/public-api/v1`): una clave de la empresa, como
 * siempre, o la plataforma de RRHH con el secreto del puente
 * (`RRHH_HANDOFF_SECRET`) y el id de la empresa en `X-Organization-Id`.
 *
 * Con el secreto, sólo las empresas del árbol de `RRHH_HANDOFF_ORG_IDS` que no se
 * dieron de baja; RRHH actúa a nombre del primer administrador de la consultora
 * (ver `actorDelPuente`). Sin el puente configurado, o con otro valor, es la
 * puerta de siempre.
 *
 * Sólo va en la API pública: las rutas de cursos y del MCP también aceptan claves,
 * y el secreto del puente no tiene que abrirlas.
 */
export const publicApiAuthMiddleware = async (c: Context, next: Next) => {
  const config = configDelPuente();
  const autorizacion = c.req.header('Authorization') ?? '';
  const presentado = autorizacion.startsWith('Bearer ') ? autorizacion.slice('Bearer '.length).trim() : '';

  if (!config || !secretoValido(presentado, config)) {
    return automationKeyMiddleware(c, next);
  }

  const org = await organizacionDelPuente(c.req.header(RRHH_ORGANIZATION_HEADER)?.trim(), config);
  if (!org) {
    return c.json(
      { success: false, error: 'That organization is not available to RRHH', code: ErrorCodes.FORBIDDEN },
      403
    );
  }

  const actorId = await actorDelPuente(org);
  if (!actorId) {
    return c.json(
      { success: false, error: 'The organization has no administrator to act on behalf of', code: ErrorCodes.FORBIDDEN },
      403
    );
  }

  c.set('automationKey', llaveDelPuente(org.id, actorId));
  c.set('orgId', org.id);
  c.set('actorId', actorId);

  await next();
};
