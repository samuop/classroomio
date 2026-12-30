import * as schema from '@db/schema';

import { and, eq, exists, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '@db/drizzle';

/**
 * El cambio de correo que pide un administrador para un alumno que perdió la
 * casilla. Se guarda en `verification` hasta que la persona lo confirma desde el
 * correo NUEVO; ver `services/organization/email-change.ts` en la API.
 */
export interface TEmailChangeRequest {
  /** El secreto del enlace, en hash: la base no guarda nada con lo que se pueda confirmar. */
  tokenHash: string;
  from: string;
  to: string;
  orgId: string;
  requestedBy: string;
}

/** Uno por persona: pedir otro reemplaza al anterior, que queda sin efecto. */
const identifierFor = (userId: string) => `student-email-change:${userId}`;

export async function getAccountForEmailChange(userId: string) {
  const [account] = await db
    .select({ id: schema.user.id, name: schema.user.name, email: schema.user.email, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);

  if (!account) return null;

  const memberships = await db
    .select({ organizationId: schema.organizationmember.organizationId, roleId: schema.organizationmember.roleId })
    .from(schema.organizationmember)
    .where(eq(schema.organizationmember.profileId, userId));

  return { ...account, memberships };
}

export async function isEmailOfAnotherAccount(email: string, userId: string): Promise<boolean> {
  const [other] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(sql`lower(${schema.user.email})`, email), ne(schema.user.id, userId)))
    .limit(1);

  return Boolean(other);
}

export async function saveEmailChangeRequest(
  userId: string,
  request: TEmailChangeRequest,
  expiresAt: Date
): Promise<void> {
  const identifier = identifierFor(userId);

  await db.transaction(async (tx) => {
    await tx.delete(schema.verification).where(eq(schema.verification.identifier, identifier));
    await tx.insert(schema.verification).values({ identifier, value: JSON.stringify(request), expiresAt });
  });
}

/** El pedido vigente de esa persona, o `null` si no hay o ya venció. */
export async function getEmailChangeRequest(userId: string): Promise<TEmailChangeRequest | null> {
  const [row] = await db
    .select({ value: schema.verification.value })
    .from(schema.verification)
    .where(
      and(eq(schema.verification.identifier, identifierFor(userId)), gt(schema.verification.expiresAt, new Date()))
    )
    .limit(1);

  return row ? (JSON.parse(row.value) as TEmailChangeRequest) : null;
}

/**
 * Cambia el correo de la cuenta en todos los lugares donde vive, o en ninguno.
 *
 * El correo está copiado en cinco tablas además de la de ingreso, y cada pantalla
 * lee la suya: cambiarlo en una sola dejaba a la persona con dos correos.
 *
 * - `stale`: el pedido ya se usó, se reemplazó, o la cuenta cambió de correo.
 * - `taken`: ese correo ya tiene otra cuenta.
 */
export async function applyEmailChange(
  userId: string,
  request: TEmailChangeRequest
): Promise<'done' | 'stale' | 'taken'> {
  const { from, to } = request;

  return db.transaction(async (tx) => {
    // Con la fila tomada, dos clics a la vez pasan de a uno.
    const [account] = await tx
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .for('update');

    if (!account || account.email.toLowerCase() !== from) return 'stale';

    const [other] = await tx
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(and(eq(sql`lower(${schema.user.email})`, to), ne(schema.user.id, userId)))
      .limit(1);

    if (other) return 'taken';

    const used = await tx
      .delete(schema.verification)
      .where(
        and(
          eq(schema.verification.identifier, identifierFor(userId)),
          eq(schema.verification.value, JSON.stringify(request)),
          gt(schema.verification.expiresAt, new Date())
        )
      )
      .returning({ id: schema.verification.id });

    if (used.length === 0) return 'stale';

    const now = new Date().toISOString();

    // Si a ese correo ya se lo había invitado, la fila pendiente ocupa el lugar
    // (una empresa no puede tener dos veces el mismo correo) y la invitación
    // crearía una segunda cuenta, vacía. Sólo filas sin cuenta, y sólo donde la
    // persona ya está.
    const memberships = await tx
      .select({ organizationId: schema.organizationmember.organizationId })
      .from(schema.organizationmember)
      .where(eq(schema.organizationmember.profileId, userId));
    const orgIds = memberships.map(({ organizationId }) => organizationId);

    if (orgIds.length > 0) {
      await tx
        .delete(schema.organizationmember)
        .where(
          and(
            inArray(schema.organizationmember.organizationId, orgIds),
            eq(sql`lower(${schema.organizationmember.email})`, to),
            isNull(schema.organizationmember.profileId)
          )
        );
      await tx
        .update(schema.organizationInvite)
        .set({ isRevoked: true, revokedByProfileId: request.requestedBy, revokedAt: now, updatedAt: now })
        .where(
          and(
            inArray(schema.organizationInvite.organizationId, orgIds),
            eq(sql`lower(${schema.organizationInvite.email})`, to),
            eq(schema.organizationInvite.isRevoked, false),
            isNull(schema.organizationInvite.acceptedAt)
          )
        );
    }

    const ownGroups = tx
      .select({ groupId: schema.groupmember.groupId })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.profileId, userId));
    await tx
      .delete(schema.groupmember)
      .where(
        and(
          inArray(schema.groupmember.groupId, ownGroups),
          eq(sql`lower(${schema.groupmember.email})`, to),
          isNull(schema.groupmember.profileId)
        )
      );

    await tx.update(schema.user).set({ email: to, emailVerified: true }).where(eq(schema.user.id, userId));
    await tx
      .update(schema.profile)
      .set({ email: to, isEmailVerified: true, updatedAt: now })
      .where(eq(schema.profile.id, userId));
    await tx
      .update(schema.organizationmember)
      .set({ email: to })
      .where(eq(schema.organizationmember.profileId, userId));
    await tx.update(schema.groupmember).set({ email: to }).where(eq(schema.groupmember.profileId, userId));
    await tx.update(schema.programMember).set({ email: to }).where(eq(schema.programMember.profileId, userId));

    // Muchos alumnos entran siempre por el enlace de su invitación: con el correo
    // viejo les diría que es para otra persona.
    await tx
      .update(schema.organizationInvite)
      .set({ email: to, updatedAt: now })
      .where(eq(schema.organizationInvite.acceptedByProfileId, userId));

    return 'done';
  });
}
