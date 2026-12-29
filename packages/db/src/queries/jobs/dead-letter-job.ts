import * as schema from '@db/schema';

import { and, desc, eq, gt, inArray, isNull, lt, or } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TDeadLetterJob, TNewDeadLetterJob } from '@db/types';

/**
 * Dead-letter ledger. Populated on attempt exhaustion or explicit failure;
 * consumed by the admin UI for replay/triage and by maintenance retention.
 */

export async function recordDeadLetterJob(
  values: TNewDeadLetterJob,
  dbClient: DbOrTxClient = db
): Promise<TDeadLetterJob> {
  try {
    const [row] = await dbClient.insert(schema.deadLetterJob).values(values).returning();
    if (!row) {
      throw new Error('Insert returned no row');
    }

    return row;
  } catch (error) {
    console.error('recordDeadLetterJob error:', error);
    throw new Error('Failed to record dead-letter job');
  }
}

export async function listDeadLetterJobs(
  options: { domain?: string; organizationId?: string; limit?: number } = {}
): Promise<TDeadLetterJob[]> {
  try {
    const limit = options.limit ?? 100;
    const conditions = [];
    if (options.domain) {
      conditions.push(eq(schema.deadLetterJob.domain, options.domain));
    }
    if (options.organizationId) {
      conditions.push(eq(schema.deadLetterJob.organizationId, options.organizationId));
    }

    return await db
      .select()
      .from(schema.deadLetterJob)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.deadLetterJob.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('listDeadLetterJobs error:', error);
    throw new Error('Failed to list dead-letter jobs');
  }
}

/** De qué empresas puede ver los correos que no llegaron quien pregunta. */
export type AlcanceDeCorreos = 'todas' | { orgId: string };

/** Los de esa empresa y los de sus empresas hijas; o todos, para el operador de la plataforma. */
function dentroDelAlcance(alcance: AlcanceDeCorreos) {
  if (alcance === 'todas') return undefined;

  const empresas = db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(or(eq(schema.organization.id, alcance.orgId), eq(schema.organization.parentOrganizationId, alcance.orgId)));

  return inArray(schema.deadLetterJob.organizationId, empresas);
}

const CORREO_FALLIDO = {
  id: schema.deadLetterJob.id,
  organizationId: schema.deadLetterJob.organizationId,
  organizationName: schema.organization.name,
  payload: schema.deadLetterJob.payload,
  error: schema.deadLetterJob.error,
  createdAt: schema.deadLetterJob.createdAt
};

/** Los correos que se abandonaron y nadie dio por vistos, del más nuevo al más viejo. */
export async function listFailedEmails(alcance: AlcanceDeCorreos, desde: string, limit = 50) {
  return db
    .select(CORREO_FALLIDO)
    .from(schema.deadLetterJob)
    .leftJoin(schema.organization, eq(schema.organization.id, schema.deadLetterJob.organizationId))
    .where(
      and(
        eq(schema.deadLetterJob.domain, 'emails'),
        isNull(schema.deadLetterJob.dismissedAt),
        gt(schema.deadLetterJob.createdAt, desde),
        dentroDelAlcance(alcance)
      )
    )
    .orderBy(desc(schema.deadLetterJob.createdAt))
    .limit(limit);
}

/** @returns `false` si no existe o es de una empresa que quien pregunta no ve. */
export async function dismissFailedEmail(id: string, alcance: AlcanceDeCorreos): Promise<boolean> {
  const filas = await db
    .update(schema.deadLetterJob)
    .set({ dismissedAt: new Date().toISOString() })
    .where(and(eq(schema.deadLetterJob.id, id), eq(schema.deadLetterJob.domain, 'emails'), dentroDelAlcance(alcance)))
    .returning({ id: schema.deadLetterJob.id });

  return filas.length > 0;
}

/** Los que todavía no se le contaron por correo al operador. */
export async function listFailedEmailsToNotify(desde: string, limit = 100) {
  return db
    .select(CORREO_FALLIDO)
    .from(schema.deadLetterJob)
    .leftJoin(schema.organization, eq(schema.organization.id, schema.deadLetterJob.organizationId))
    .where(
      and(
        eq(schema.deadLetterJob.domain, 'emails'),
        isNull(schema.deadLetterJob.notifiedAt),
        gt(schema.deadLetterJob.createdAt, desde)
      )
    )
    .orderBy(schema.deadLetterJob.createdAt)
    .limit(limit);
}

export async function markFailedEmailsNotified(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  await db
    .update(schema.deadLetterJob)
    .set({ notifiedAt: new Date().toISOString() })
    .where(inArray(schema.deadLetterJob.id, ids));
}

/**
 * Un correo que salió sin pasar por la cola (la contraseña, la verificación) y no
 * se pudo entregar. Nunca tira: contar el rebote no puede romper lo que lo causó.
 */
export async function recordFailedDirectEmail(correo: { template: string; to: string; error?: string }): Promise<void> {
  await recordDeadLetterJob({
    domain: 'emails',
    queueName: 'emails',
    jobName: 'directo',
    payload: { kind: 'template', template: correo.template, to: correo.to },
    error: { code: 'DIRECT_SEND_FAILED', message: correo.error ?? 'unknown' },
    attempts: 1
  }).catch((error) => console.error('recordFailedDirectEmail error:', error));
}

export async function markDeadLetterReplayed(deadLetterId: string, dbClient: DbOrTxClient = db): Promise<void> {
  try {
    await dbClient
      .update(schema.deadLetterJob)
      .set({ replayedAt: new Date().toISOString() })
      .where(eq(schema.deadLetterJob.id, deadLetterId));
  } catch (error) {
    console.error('markDeadLetterReplayed error:', error);
    throw new Error('Failed to mark dead-letter job replayed');
  }
}

export async function pruneDeadLetterJobsOlderThan(isoCutoff: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const deleted = await dbClient
      .delete(schema.deadLetterJob)
      .where(lt(schema.deadLetterJob.createdAt, isoCutoff))
      .returning({ id: schema.deadLetterJob.id });

    return deleted.length;
  } catch (error) {
    console.error('pruneDeadLetterJobsOlderThan error:', error);
    throw new Error('Failed to prune dead-letter jobs');
  }
}
