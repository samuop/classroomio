import { dismissFailedEmail, listFailedEmails, type AlcanceDeCorreos } from '@cio/db/queries';
import { isPlatformAdminRole } from '@cio/utils/constants';
import { contarCorreoFallido } from '@cio/utils/functions/correo-rebotado';

import { AppError, ErrorCodes } from '@api/utils/errors';

/** Lo que se muestra en la campana. */
const DIAS = 30;

/**
 * Quién ve qué: el administrador de una empresa, los de la suya y los de sus
 * empresas hijas (la consultora es quien suele invitar); quien opera la
 * plataforma, todos, también los que no son de ninguna.
 */
function alcanceDe(orgId: string, rol: string | null | undefined): AlcanceDeCorreos {
  return isPlatformAdminRole(rol) ? 'todas' : { orgId };
}

/** Los correos que no llegaron y nadie dio por vistos. */
export async function correosFallidosService(orgId: string, rol: string | null | undefined) {
  const desde = new Date(Date.now() - DIAS * 86_400_000).toISOString();
  const filas = await listFailedEmails(alcanceDe(orgId, rol), desde);

  return filas.map((fila) => ({
    id: fila.id,
    ...contarCorreoFallido(fila),
    // El nombre sólo hace falta cuando no es la empresa que se está mirando.
    empresa: fila.organizationId && fila.organizationId !== orgId ? fila.organizationName : null,
    createdAt: fila.createdAt
  }));
}

export async function darPorVistoCorreoFallidoService(id: string, orgId: string, rol: string | null | undefined) {
  if (!(await dismissFailedEmail(id, alcanceDe(orgId, rol)))) {
    throw new AppError('Ese aviso ya no existe', ErrorCodes.NOT_FOUND, 404);
  }
}
