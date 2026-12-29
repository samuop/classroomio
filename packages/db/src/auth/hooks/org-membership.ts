import * as schema from '@db/schema';

import { and, eq, isNull } from 'drizzle-orm';

import { db } from '@db/drizzle';
import { enrollUsersInCourseGroups } from '@db/queries/group';
import { getOrgCourseGroups } from '@db/queries/course';
import { markUserAndProfileEmailVerified } from '@db/queries/auth';

const DEFAULT_STUDENT_ROLE_ID = 3;

/**
 * Ensure a user is a member of the given organization.
 * If membership exists, no-op. If there's a pending invite, accept it.
 * Otherwise create membership with the given roleId or the student role.
 */
export async function ensureOrgMembership(
  userId: string,
  email: string,
  orgId: string,
  roleId?: number
): Promise<void> {
  const emailLower = email.toLowerCase();

  const [existingByProfile] = await db
    .select()
    .from(schema.organizationmember)
    .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.profileId, userId)))
    .limit(1);

  if (existingByProfile) {
    return;
  }

  /** Audience import pre-creates a row with org + email before profile exists; do not insert again. */
  const [existingByEmail] = await db
    .select()
    .from(schema.organizationmember)
    .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.email, emailLower)))
    .limit(1);

  if (existingByEmail?.profileId && existingByEmail.profileId !== userId) {
    console.error('ensureOrgMembership: org member email already linked to another profile');
    return;
  }

  const [invite] = await db
    .select()
    .from(schema.organizationInvite)
    .where(
      and(
        eq(schema.organizationInvite.organizationId, orgId),
        eq(schema.organizationInvite.email, emailLower),
        eq(schema.organizationInvite.isRevoked, false),
        isNull(schema.organizationInvite.acceptedAt)
      )
    )
    .limit(1);

  if (invite) {
    await db.transaction(async (tx) => {
      if (existingByEmail) {
        await tx
          .update(schema.organizationmember)
          .set({
            profileId: userId,
            email: emailLower,
            roleId: invite.roleId,
            verified: true
          })
          .where(eq(schema.organizationmember.id, existingByEmail.id));
      } else {
        await tx.insert(schema.organizationmember).values({
          organizationId: orgId,
          profileId: userId,
          email: emailLower,
          roleId: invite.roleId,
          verified: true
        });
      }

      await tx
        .update(schema.organizationInvite)
        .set({
          acceptedAt: new Date().toISOString(),
          acceptedByProfileId: userId,
          updatedAt: new Date().toISOString()
        })
        .where(eq(schema.organizationInvite.id, invite.id));

      await markUserAndProfileEmailVerified(userId, tx);
    });

    const metadata = invite.metadata as Record<string, unknown> | null;
    const courseIds = Array.isArray(metadata?.courseIds) ? (metadata.courseIds as string[]) : [];

    if (courseIds.length > 0) {
      try {
        const courseGroups = await getOrgCourseGroups(orgId, courseIds);
        const validGroupIds = courseGroups.map((cg) => cg.groupId).filter(Boolean) as string[];
        await enrollUsersInCourseGroups(validGroupIds, [{ profileId: userId, email: emailLower }], invite.roleId);
      } catch (error) {
        console.error('ensureOrgMembership course enrollment error:', error);
      }
    }

    return;
  }

  const finalRoleId = roleId ?? DEFAULT_STUDENT_ROLE_ID;

  if (existingByEmail) {
    await db
      .update(schema.organizationmember)
      .set({
        profileId: userId,
        verified: true,
        roleId: finalRoleId
      })
      .where(eq(schema.organizationmember.id, existingByEmail.id));

    return;
  }

  await db.insert(schema.organizationmember).values({
    organizationId: orgId,
    profileId: userId,
    email: emailLower,
    roleId: finalRoleId,
    verified: true
  });
}
