import crypto from 'node:crypto';

import {
  applyEmailChange,
  getAccountForEmailChange,
  getEmailChangeRequest,
  isEmailOfAnotherAccount,
  saveEmailChangeRequest,
  type TEmailChangeRequest
} from '@cio/db/queries/auth';
import {
  getOrganizationAudienceMember,
  getOrganizationById,
  revokeActiveOrganizationInvitesByEmails
} from '@cio/db/queries/organization';
import { buildEmailFromName } from '@cio/email';
import { ROLE, isPlatformAdminRole } from '@cio/utils/constants';

import { getDashboardBaseUrl } from '@api/config/dashboard-url';
import { enqueueRawEmail } from '@api/services/jobs';
import { resolveOrgDisplayName } from '@api/services/organization/org-brand';
import { resolveSenderName } from '@api/services/organization/sender-name';
import { formatDisplayDateTime } from '@api/utils/display-date';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { resolveOrgUrlIdentity } from '@api/utils/org-url';

/**
 * Cambiarle el correo a un alumno que perdió la casilla.
 *
 * El cambio propio (ajustes de la cuenta) se confirma desde el correo VIEJO: a
 * quien lo perdió no le sirve, y la única salida era una cuenta nueva, vacía
 * (2026-12-30: una alumna con el curso terminado).
 *
 * Quien cambia el correo de una cuenta puede terminar entrando en ella, porque
 * con el correo se pide una contraseña nueva. De ahí las tres reglas:
 *
 * 1. Lo pide un administrador, sólo para alumnos, y sólo si administra TODAS las
 *    empresas de esa cuenta.
 * 2. No cambia nada hasta que se confirma desde el correo nuevo. Un pedido nuevo
 *    anula el anterior: si el correo se escribió mal, basta con pedirlo de nuevo.
 * 3. Al correo viejo se le avisa, y queda en la auditoría quién lo pidió.
 */

const VIGENCIA_MS = 2 * 24 * 60 * 60 * 1000;

export interface Administrador {
  id: string;
  role?: string | null;
  orgRoles: Record<string, number>;
}

const hashDe = (secreto: string) => crypto.createHash('sha256').update(secreto).digest('hex');

/** Los nombres los escribe la gente, y esto es HTML. */
function texto(valor: string): string {
  return valor.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** `ana@ejemplo.com` → `an•••@ejemplo.com`: quien abre el enlace puede no ser quien se cree. */
export function taparCorreo(correo: string): string {
  const [nombre, dominio] = correo.split('@');

  return `${nombre.slice(0, 2)}•••@${dominio}`;
}

/** Con qué empresa, qué dirección y qué remitente se le habla a la persona. */
async function comoSePresenta(orgId: string) {
  const organization = await getOrganizationById(orgId);
  if (!organization) throw new AppError('Esa empresa ya no existe', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);

  return {
    empresa: await resolveOrgDisplayName(orgId, organization.name),
    base: getDashboardBaseUrl(await resolveOrgUrlIdentity(organization)),
    from: buildEmailFromName(await resolveSenderName(orgId))
  };
}

export async function pedirCambioDeCorreo(orgId: string, memberId: number, nuevo: string, admin: Administrador) {
  const miembro = await getOrganizationAudienceMember(orgId, memberId);
  if (!miembro) throw new AppError('Ese alumno ya no está en la empresa', ErrorCodes.NOT_FOUND, 404);
  if (!miembro.profileId) {
    throw new AppError(
      'Todavía no creó su cuenta: eliminá esta invitación e invitalo con el correo correcto.',
      ErrorCodes.VALIDATION_ERROR,
      400
    );
  }

  const cuenta = await getAccountForEmailChange(miembro.profileId);
  if (!cuenta) throw new AppError('Esa cuenta ya no existe', ErrorCodes.NOT_FOUND, 404);

  const esSoloAlumno =
    !isPlatformAdminRole(cuenta.role) && cuenta.memberships.every(({ roleId }) => roleId === ROLE.STUDENT);
  if (!esSoloAlumno) {
    throw new AppError(
      'Esta persona también es parte de un equipo: el correo lo cambia ella misma, desde los ajustes de su cuenta.',
      ErrorCodes.FORBIDDEN,
      403
    );
  }

  const administraTodas =
    isPlatformAdminRole(admin.role) ||
    cuenta.memberships.every(({ organizationId }) => admin.orgRoles[organizationId] === ROLE.ADMIN);
  if (!administraTodas) {
    throw new AppError(
      'Esta cuenta también es alumna de otra empresa que no administrás. Pedile el cambio a quien opera la plataforma.',
      ErrorCodes.FORBIDDEN,
      403
    );
  }

  const from = cuenta.email.toLowerCase().trim();
  const to = nuevo.toLowerCase().trim();

  if (to === from) {
    throw new AppError('Ese ya es el correo de esta persona.', ErrorCodes.VALIDATION_ERROR, 400, 'email');
  }
  if (await isEmailOfAnotherAccount(to, cuenta.id)) {
    throw new AppError('Ese correo ya tiene otra cuenta en la plataforma.', ErrorCodes.CONFLICT, 409, 'email');
  }

  const { empresa, base, from: remitente } = await comoSePresenta(orgId);
  const secreto = crypto.randomBytes(32).toString('base64url');
  const vence = new Date(Date.now() + VIGENCIA_MS);

  await saveEmailChangeRequest(
    cuenta.id,
    { tokenHash: hashDe(secreto), from, to, orgId, requestedBy: admin.id },
    vence
  );

  // Si a ese correo ya se lo había invitado, aceptar la invitación crearía una
  // segunda cuenta y este cambio dejaría de poder hacerse.
  const anuladas = await revokeActiveOrganizationInvitesByEmails(orgId, [to], admin.id);

  // Después del `#` no viaja al servidor: el secreto no queda en ningún registro.
  const enlace = `${base}/change-email#${cuenta.id}.${secreto}`;

  await enqueueRawEmail({
    to,
    subject: 'Confirmá tu nuevo correo',
    content: `
    <p>Hola, ${texto(cuenta.name)}:</p>
    <p>En <strong>${texto(empresa)}</strong> pidieron que tu cuenta pase a usar este correo. Tus cursos, tu avance y tus notas quedan como están.</p>
    <p>Para terminar el cambio, confirmalo:</p>
    <div><a class="button" href="${enlace}">Confirmar mi correo</a></div>
    <p>El enlace vence el ${formatDisplayDateTime(vence.toISOString())}. Si no sabés de qué se trata, no hagas nada: sin tu confirmación no cambia nada.</p>
  `,
    from: remitente,
    orgId,
    template: 'studentEmailChange'
  });

  return { from, to, expiresAt: vence.toISOString(), revokedInvites: anuladas.length };
}

const enlaceVencido = () =>
  new AppError(
    'Este enlace ya no sirve: venció, ya se usó o se pidió otro. Pedí que te lo manden de nuevo.',
    ErrorCodes.NOT_FOUND,
    404
  );

async function leerEnlace(token: string): Promise<{ userId: string; pedido: TEmailChangeRequest }> {
  const [userId, secreto] = token.split('.');
  const pedido = await getEmailChangeRequest(userId);
  if (!pedido) throw enlaceVencido();

  const esperado = Buffer.from(pedido.tokenHash);
  const recibido = Buffer.from(hashDe(secreto));
  if (esperado.length !== recibido.length || !crypto.timingSafeEqual(esperado, recibido)) throw enlaceVencido();

  return { userId, pedido };
}

/** Lo que la persona ve antes de confirmar. */
export async function verCambioDeCorreo(token: string) {
  const { pedido } = await leerEnlace(token);
  const { empresa } = await comoSePresenta(pedido.orgId);

  return { organizationName: empresa, currentEmail: taparCorreo(pedido.from), newEmail: pedido.to };
}

export async function confirmarCambioDeCorreo(token: string) {
  const { userId, pedido } = await leerEnlace(token);
  const resultado = await applyEmailChange(userId, pedido);

  if (resultado === 'stale') throw enlaceVencido();
  if (resultado === 'taken') {
    throw new AppError('Ese correo ya tiene otra cuenta en la plataforma.', ErrorCodes.CONFLICT, 409);
  }

  await avisarAlCorreoViejo(pedido);

  return { userId, pedido };
}

/** El cambio ya está hecho: que este aviso falle no puede contestarle un error a la persona. */
async function avisarAlCorreoViejo({ from, to, orgId }: TEmailChangeRequest): Promise<void> {
  try {
    const { empresa, from: remitente } = await comoSePresenta(orgId);

    await enqueueRawEmail({
      to: from,
      subject: 'Tu cuenta ahora usa otro correo',
      content: `
    <p>Hola:</p>
    <p>Tu cuenta de <strong>${texto(empresa)}</strong> pasó a usar el correo <strong>${texto(taparCorreo(to))}</strong>. Desde ahora se entra con ese.</p>
    <p>Si no lo pediste, avisale a tu empresa.</p>
  `,
      from: remitente,
      orgId,
      template: 'studentEmailChanged'
    });
  } catch (error) {
    console.error('No se pudo avisar del cambio al correo viejo:', error);
  }
}
