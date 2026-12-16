import * as schema from '@db/schema';

import { ROLE } from '@cio/utils/constants';

import { and, asc, eq, gt, inArray, isNotNull, isNull, like, lt, or } from 'drizzle-orm';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { db } from '@db/drizzle';

/**
 * La entrada desde la plataforma de RRHH: quien ya está adentro de RRHH pasa al
 * Campus sin volver a poner la contraseña.
 *
 * El repositorio es público: el código se ve, y la seguridad no puede depender
 * de que no se vea. Depende de cinco cosas que sí se controlan:
 *
 * 1. **Todo lo que conecta las dos plataformas está en el `.env` del servidor**:
 *    el secreto compartido (`RRHH_HANDOFF_SECRET`) y las empresas que RRHH
 *    puede abrir (`RRHH_HANDOFF_ORG_IDS`). Nada en la base ni en la pantalla.
 *    Sin las dos, la entrada no existe: la ruta responde 404.
 * 2. **El secreto no sale nunca del servidor.** RRHH lo usa de servidor a
 *    servidor para pedir un código; al navegador sólo llega el código.
 * 3. **El código es de un solo uso y vence en 60 segundos.** Se guarda sólo su
 *    hash: quien lea la base no puede usar uno vigente. Canjearlo lo borra en la
 *    misma consulta, así que dos pestañas con el mismo enlace no entran las dos.
 * 4. **Sólo abre empresas del árbol que habilita el `.env`** (la consultora y sus
 *    empresas hijas), y sólo a quien ya es miembro de una de ellas. Si el
 *    secreto se filtrara, no alcanza a ninguna otra empresa del Campus.
 * 5. **Nunca a una cuenta con rol global** (el operador de la plataforma), ni a
 *    una bloqueada. Y no crea cuentas: quien todavía no tiene una entra por la
 *    invitación, como siempre.
 *
 * El mismo secreto le abre a RRHH la API pública (`/public-api/v1`) de esas
 * empresas, sin una clave por empresa (ver `publicApiAuthMiddleware`): conectar
 * una empresa de RRHH con la suya del Campus es elegirla de una lista. Las
 * mismas reglas: sólo el árbol del `.env`, sólo empresas que no se dieron de baja.
 */

/** Cuánto vive un código de entrada. Alcanza para una redirección, no para copiarlo y usarlo después. */
export const HANDOFF_TTL_MS = 60_000;

/** El largo mínimo del secreto: 32 caracteres, lo que da `openssl rand -hex 16` o más. */
export const HANDOFF_SECRET_MIN_LENGTH = 32;

const PREFIJO = 'rrhh-handoff:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class HandoffError extends Error {
  constructor(
    message: string,
    public code: 'NO_ACCOUNT' | 'PRIVILEGED_ACCOUNT' | 'NOT_IN_TREE',
    public statusCode: 403 | 404
  ) {
    super(message);
    this.name = 'HandoffError';
  }
}

export interface ConfigDelPuente {
  secreto: string;
  /** Las empresas raíz: ellas y sus empresas hijas son las que RRHH puede abrir. */
  raices: string[];
}

/**
 * La configuración, leída del entorno. `null` es «apagado»: falta el secreto,
 * es corto, o no hay ninguna empresa válida. Una configuración a medias se toma
 * como apagada y no como abierta.
 */
export function configDelPuente(env: Record<string, string | undefined> = process.env): ConfigDelPuente | null {
  const secreto = env.RRHH_HANDOFF_SECRET?.trim() ?? '';
  const raices = (env.RRHH_HANDOFF_ORG_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (secreto.length < HANDOFF_SECRET_MIN_LENGTH) return null;
  if (raices.length === 0 || !raices.every((id) => UUID.test(id))) return null;

  return { secreto, raices };
}

/**
 * Si el secreto recibido es el del `.env`. En tiempo constante: se comparan los
 * hashes, que tienen siempre el mismo largo, así el tiempo de respuesta no dice
 * cuántos caracteres acertó.
 */
export function secretoValido(recibido: string | null | undefined, config: ConfigDelPuente): boolean {
  if (!recibido) return false;

  const a = createHash('sha256').update(recibido).digest();
  const b = createHash('sha256').update(config.secreto).digest();

  return timingSafeEqual(a, b);
}

/**
 * A dónde se va después de entrar: sólo una ruta de este mismo sitio. `//otro.sitio`
 * y `/\otro.sitio` también empiezan con barra, y el navegador los lee como otro
 * sitio: sin este control la entrada serviría para mandar a alguien afuera.
 */
export function destinoSeguro(redirect: string | null | undefined): string {
  if (!redirect || !redirect.startsWith('/')) return '/';
  if (redirect.startsWith('//') || redirect.startsWith('/\\')) return '/';
  if (/[\u0000-\u001f]/.test(redirect)) return '/';

  return redirect;
}

const hashDelCodigo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');

/**
 * Las empresas del árbol del `.env`: una raíz o una hija de una raíz, que no se
 * dio de baja. El árbol tiene un solo nivel (consultora → clientes): una nieta no
 * está.
 */
const delArbol = (config: ConfigDelPuente) =>
  and(
    isNull(schema.organization.deletedAt),
    or(inArray(schema.organization.id, config.raices), inArray(schema.organization.parentOrganizationId, config.raices))
  );

/** Una empresa que RRHH puede usar. */
export interface OrganizacionDelPuente {
  id: string;
  name: string;
  siteName: string | null;
  parentOrganizationId: string | null;
}

const COLUMNAS_DE_LA_ORGANIZACION = {
  id: schema.organization.id,
  name: schema.organization.name,
  siteName: schema.organization.siteName,
  parentOrganizationId: schema.organization.parentOrganizationId
};

/** Las empresas que RRHH puede conectar: las raíces primero, después sus hijas, por nombre. */
export async function organizacionesDelPuente(config: ConfigDelPuente): Promise<OrganizacionDelPuente[]> {
  const filas = await db
    .select(COLUMNAS_DE_LA_ORGANIZACION)
    .from(schema.organization)
    .where(delArbol(config))
    .orderBy(asc(schema.organization.name));

  return [...filas.filter((o) => !o.parentOrganizationId), ...filas.filter((o) => o.parentOrganizationId)];
}

/** La empresa de ese id, si es del árbol del `.env` y no se dio de baja. Si no, `null`. */
export async function organizacionDelPuente(
  id: string | null | undefined,
  config: ConfigDelPuente
): Promise<OrganizacionDelPuente | null> {
  if (!id || !UUID.test(id)) return null;

  const [fila] = await db
    .select(COLUMNAS_DE_LA_ORGANIZACION)
    .from(schema.organization)
    .where(and(eq(schema.organization.id, id), delArbol(config)))
    .limit(1);

  return fila ?? null;
}

/**
 * En nombre de quién actúa RRHH en esa empresa (quién invita, quién saca a
 * alguien): el primer administrador que tuvo su consultora, la raíz. Es lo que
 * hacía la clave de una empresa, que quedaba a nombre del administrador que la
 * creó. `null` si la raíz no tiene ninguno.
 */
export async function actorDelPuente(org: OrganizacionDelPuente): Promise<string | null> {
  const [fila] = await db
    .select({ profileId: schema.organizationmember.profileId })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, org.parentOrganizationId ?? org.id),
        eq(schema.organizationmember.roleId, ROLE.ADMIN),
        isNotNull(schema.organizationmember.profileId)
      )
    )
    .orderBy(asc(schema.organizationmember.createdAt), asc(schema.organizationmember.id))
    .limit(1);

  return fila?.profileId ?? null;
}

/**
 * El código de entrada para una persona, si puede entrar. Lo pide RRHH de
 * servidor a servidor, con el secreto.
 */
export async function emitirCodigoDeEntrada(
  email: string,
  config: ConfigDelPuente,
  ahora: Date = new Date()
): Promise<{ codigo: string; venceAt: Date }> {
  const emailLower = email.trim().toLowerCase();

  const [cuenta] = await db
    .select({ id: schema.user.id, role: schema.user.role, banned: schema.user.banned })
    .from(schema.user)
    .where(eq(schema.user.email, emailLower))
    .limit(1);

  if (!cuenta) {
    throw new HandoffError('No account with that email', 'NO_ACCOUNT', 404);
  }

  // Cualquier rol que no sea el común, y no sólo los conocidos: un rol nuevo
  // tiene que entrar a esta lista a propósito, no heredar el permiso por olvido.
  if ((cuenta.role && cuenta.role !== 'user') || cuenta.banned) {
    console.warn('rrhh-handoff: cuenta con rol global o bloqueada rechazada');
    throw new HandoffError('This account cannot enter from RRHH', 'PRIVILEGED_ACCOUNT', 403);
  }

  // Miembro de una empresa del árbol que no se dio de baja.
  const [miembro] = await db
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.organizationmember.organizationId))
    .where(and(eq(schema.organizationmember.profileId, cuenta.id), delArbol(config)))
    .limit(1);

  if (!miembro) {
    console.warn('rrhh-handoff: cuenta fuera de las empresas habilitadas rechazada');
    throw new HandoffError('That account is not in the organizations RRHH can open', 'NOT_IN_TREE', 403);
  }

  // Los códigos vencidos que nadie canjeó no se acumulan.
  await db
    .delete(schema.verification)
    .where(and(like(schema.verification.identifier, `${PREFIJO}%`), lt(schema.verification.expiresAt, ahora)));

  const codigo = randomBytes(32).toString('base64url');
  const venceAt = new Date(ahora.getTime() + HANDOFF_TTL_MS);

  await db.insert(schema.verification).values({
    identifier: `${PREFIJO}${hashDelCodigo(codigo)}`,
    value: cuenta.id,
    expiresAt: venceAt
  });

  return { codigo, venceAt };
}

/**
 * Canjea un código: devuelve de quién era, o `null` si no existe, venció o ya
 * se usó. Borrarlo y leerlo es una sola consulta: el segundo canje no encuentra
 * nada. La cuenta se vuelve a mirar: en los 60 segundos la pudieron bloquear.
 */
export async function canjearCodigoDeEntrada(codigo: string, ahora: Date = new Date()): Promise<{ userId: string } | null> {
  if (!codigo || codigo.length > 100) return null;

  const [fila] = await db
    .delete(schema.verification)
    .where(
      and(
        eq(schema.verification.identifier, `${PREFIJO}${hashDelCodigo(codigo)}`),
        gt(schema.verification.expiresAt, ahora)
      )
    )
    .returning({ userId: schema.verification.value });

  if (!fila) return null;

  const [cuenta] = await db
    .select({ id: schema.user.id, role: schema.user.role, banned: schema.user.banned })
    .from(schema.user)
    .where(eq(schema.user.id, fila.userId))
    .limit(1);

  if (!cuenta || (cuenta.role && cuenta.role !== 'user') || cuenta.banned) return null;

  return { userId: cuenta.id };
}
