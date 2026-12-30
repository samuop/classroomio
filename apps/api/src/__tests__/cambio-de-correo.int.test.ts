/**
 * Cambiarle el correo a un alumno que perdió la casilla, contra un Postgres de
 * verdad: el correo está copiado en seis tablas y las trabas son de la base.
 *
 * El caso que lo pidió (2026-12-30): una alumna con el curso terminado perdió su
 * correo, y la invitaron con el nuevo. Aceptarla le creaba una cuenta vacía.
 *
 * Se corre aparte, con `pnpm --filter @cio/api test:db`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';

const enqueueRawEmail = vi.hoisted(() => vi.fn(async () => ({ jobIds: ['j'] })));
vi.mock('@api/services/jobs', () => ({ enqueueRawEmail }));

import { ROLE } from '@cio/utils/constants';
import {
  and,
  db,
  eq,
  group,
  groupmember,
  inArray,
  organization,
  organizationInvite,
  organizationmember,
  profile,
  user,
  verification
} from '@cio/db/drizzle';
import {
  confirmarCambioDeCorreo,
  pedirCambioDeCorreo,
  verCambioDeCorreo
} from '@api/services/organization/email-change';

/** Marca de esta corrida: la base de desarrollo es compartida. */
const RUN = randomUUID().slice(0, 8);
const ALUMNA = randomUUID();
const ADMIN = randomUUID();
const TUTORA = randomUUID();
const OTRO = randomUUID();
const PERSONAS = [ALUMNA, ADMIN, TUTORA, OTRO];
const correo = (id: string) => `p${PERSONAS.indexOf(id)}-${RUN}@test.local`;
const NUEVO = `nueva-${RUN}@test.local`;
const NUEVO_2 = `nueva2-${RUN}@test.local`;

const EMPRESA = randomUUID();
const AJENA = randomUUID();
const GRUPO = randomUUID();

const comoAdmin = { id: ADMIN, role: null, orgRoles: { [EMPRESA]: ROLE.ADMIN } };

async function filaDe(profileId: string, orgId = EMPRESA) {
  const [fila] = await db
    .select()
    .from(organizationmember)
    .where(and(eq(organizationmember.profileId, profileId), eq(organizationmember.organizationId, orgId)));
  return fila;
}

const correosMandados = () =>
  (enqueueRawEmail.mock.calls as unknown as Array<[{ to: string; content: string }]>).map(([correo]) => correo);

/** El secreto, sacado del enlace del correo: es lo único que lo tiene. */
const tokenDe = (para: string) =>
  correosMandados()
    .filter(({ to }) => to === para)
    .at(-1)!
    .content.match(/change-email#([^"]+)"/)![1];

const correoDeLaCuenta = async (id: string) =>
  (await db.select({ email: user.email }).from(user).where(eq(user.id, id)))[0].email;

beforeAll(async () => {
  await db.insert(user).values(PERSONAS.map((id) => ({ id, name: `Persona ${RUN}`, email: correo(id) })));
  // El alta de la cuenta crea el perfil desde un hook de la librería; acá se inserta directo.
  await db
    .insert(profile)
    .values(PERSONAS.map((id) => ({ id, fullname: `Persona ${RUN}`, username: `u-${id}`, email: correo(id) })))
    .onConflictDoNothing();
  await db.insert(organization).values([
    { id: EMPRESA, name: `Empresa ${RUN}`, siteName: `empresa-${RUN}` },
    { id: AJENA, name: `Ajena ${RUN}`, siteName: `ajena-${RUN}` }
  ]);
  await db.insert(group).values({ id: GRUPO, name: `Grupo ${RUN}`, organizationId: EMPRESA });
});

afterAll(async () => {
  await db.delete(verification).where(
    inArray(
      verification.identifier,
      PERSONAS.map((id) => `student-email-change:${id}`)
    )
  );
  await db.delete(organizationInvite).where(inArray(organizationInvite.organizationId, [EMPRESA, AJENA]));
  await db.delete(groupmember).where(eq(groupmember.groupId, GRUPO));
  await db.delete(group).where(eq(group.id, GRUPO));
  await db.delete(organizationmember).where(inArray(organizationmember.organizationId, [EMPRESA, AJENA]));
  await db.delete(organization).where(inArray(organization.id, [EMPRESA, AJENA]));
  await db.delete(profile).where(inArray(profile.id, PERSONAS));
  await db.delete(user).where(inArray(user.id, PERSONAS));
});

beforeEach(async () => {
  vi.clearAllMocks();
  await db.delete(organizationInvite).where(inArray(organizationInvite.organizationId, [EMPRESA, AJENA]));
  await db.delete(groupmember).where(eq(groupmember.groupId, GRUPO));
  await db.delete(organizationmember).where(inArray(organizationmember.organizationId, [EMPRESA, AJENA]));
  for (const id of PERSONAS) {
    await db
      .update(user)
      .set({ email: correo(id), emailVerified: false })
      .where(eq(user.id, id));
    await db
      .update(profile)
      .set({ email: correo(id) })
      .where(eq(profile.id, id));
  }

  await db.insert(organizationmember).values([
    { organizationId: EMPRESA, roleId: ROLE.STUDENT, profileId: ALUMNA, email: correo(ALUMNA), verified: true },
    { organizationId: EMPRESA, roleId: ROLE.ADMIN, profileId: ADMIN, email: correo(ADMIN), verified: true },
    { organizationId: EMPRESA, roleId: ROLE.STUDENT, profileId: OTRO, email: correo(OTRO), verified: true }
  ]);
  await db
    .insert(groupmember)
    .values({ groupId: GRUPO, roleId: ROLE.STUDENT, profileId: ALUMNA, email: correo(ALUMNA) });
});

const pedir = async (nuevo = NUEVO, admin: Parameters<typeof pedirCambioDeCorreo>[3] = comoAdmin) =>
  pedirCambioDeCorreo(EMPRESA, (await filaDe(ALUMNA)).id, nuevo, admin);

describe('pedir el cambio de correo de un alumno', () => {
  it('no cambia nada todavía: manda el enlace al correo nuevo, y a nadie más', async () => {
    await pedir();

    expect(correosMandados().map(({ to }) => to)).toEqual([NUEVO]);
    expect(await correoDeLaCuenta(ALUMNA)).toBe(correo(ALUMNA));
    // La base guarda el hash, no el secreto.
    const [guardado] = await db
      .select()
      .from(verification)
      .where(eq(verification.identifier, `student-email-change:${ALUMNA}`));
    const secreto = tokenDe(NUEVO).split('.')[1];
    expect(guardado.value).not.toContain(secreto);
    expect(guardado.value).toContain(createHash('sha256').update(secreto).digest('hex'));
  });

  it('la invitación pendiente a ese correo queda anulada enseguida', async () => {
    await db.insert(organizationInvite).values({
      organizationId: EMPRESA,
      roleId: ROLE.STUDENT,
      email: NUEVO,
      tokenHash: `hash-${randomUUID()}`,
      createdByProfileId: ADMIN,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString()
    });

    expect(await pedir()).toMatchObject({ revokedInvites: 1 });

    const [invitacion] = await db.select().from(organizationInvite).where(eq(organizationInvite.email, NUEVO));
    expect(invitacion.isRevoked).toBe(true);
  });

  it('no acepta el correo de otra cuenta, ni el mismo', async () => {
    await expect(pedir(correo(OTRO))).rejects.toMatchObject({ statusCode: 409 });
    await expect(pedir(correo(ALUMNA).toUpperCase())).rejects.toMatchObject({ statusCode: 400 });
    expect(enqueueRawEmail).not.toHaveBeenCalled();
  });

  it('a alguien del equipo no se le toca el correo', async () => {
    await db
      .insert(organizationmember)
      .values({ organizationId: AJENA, roleId: ROLE.TUTOR, profileId: ALUMNA, email: correo(ALUMNA) });

    await expect(
      pedir(NUEVO, { id: ADMIN, role: null, orgRoles: { [EMPRESA]: ROLE.ADMIN, [AJENA]: ROLE.ADMIN } })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('si la cuenta también es alumna de otra empresa, no alcanza con administrar una', async () => {
    await db
      .insert(organizationmember)
      .values({ organizationId: AJENA, roleId: ROLE.STUDENT, profileId: ALUMNA, email: correo(ALUMNA) });

    await expect(pedir()).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      pedir(NUEVO, { ...comoAdmin, orgRoles: { [EMPRESA]: ROLE.ADMIN, [AJENA]: ROLE.TUTOR } })
    ).rejects.toMatchObject({
      statusCode: 403
    });
    // Quien opera la plataforma, sí; y quien administra las dos, también.
    await expect(pedir(NUEVO, { ...comoAdmin, role: 'platformAdmin' })).resolves.toMatchObject({ to: NUEVO });
    await expect(
      pedir(NUEVO, { ...comoAdmin, orgRoles: { [EMPRESA]: ROLE.ADMIN, [AJENA]: ROLE.ADMIN } })
    ).resolves.toMatchObject({ to: NUEVO });
  });
});

describe('confirmarlo desde el correo nuevo', () => {
  it('cambia el correo en todos lados y conserva la cuenta, aunque ese correo ya estuviera invitado', async () => {
    // La fila que dejó la invitación con el correo nuevo: la que chocaba.
    await db.insert(organizationmember).values({ organizationId: EMPRESA, roleId: ROLE.STUDENT, email: NUEVO });
    await db.insert(groupmember).values({ groupId: GRUPO, roleId: ROLE.STUDENT, email: NUEVO });
    await db.insert(organizationInvite).values({
      organizationId: EMPRESA,
      roleId: ROLE.STUDENT,
      email: correo(ALUMNA),
      tokenHash: `hash-${randomUUID()}`,
      createdByProfileId: ADMIN,
      acceptedByProfileId: ALUMNA,
      acceptedAt: new Date().toISOString(),
      expiresAt: new Date().toISOString()
    });
    const [inscripcion] = await db.select().from(groupmember).where(eq(groupmember.profileId, ALUMNA));

    await pedir();
    await confirmarCambioDeCorreo(tokenDe(NUEVO));

    const [cuenta] = await db.select().from(user).where(eq(user.id, ALUMNA));
    expect(cuenta).toMatchObject({ email: NUEVO, emailVerified: true });
    expect((await db.select().from(profile).where(eq(profile.id, ALUMNA)))[0].email).toBe(NUEVO);

    const miembros = await db.select().from(organizationmember).where(eq(organizationmember.email, NUEVO));
    expect(miembros).toHaveLength(1);
    expect(miembros[0].profileId).toBe(ALUMNA);

    // La MISMA inscripción: de su id cuelgan las entregas y las notas.
    const inscripciones = await db.select().from(groupmember).where(eq(groupmember.groupId, GRUPO));
    expect(inscripciones).toHaveLength(1);
    expect(inscripciones[0]).toMatchObject({ id: inscripcion.id, profileId: ALUMNA, email: NUEVO });

    // El enlace de su invitación vieja, por el que muchos entran, sigue siendo suyo.
    const [invitacion] = await db
      .select()
      .from(organizationInvite)
      .where(eq(organizationInvite.acceptedByProfileId, ALUMNA));
    expect(invitacion.email).toBe(NUEVO);

    // Nadie más cambió, y al correo viejo se le avisó.
    expect(await correoDeLaCuenta(OTRO)).toBe(correo(OTRO));
    expect(correosMandados().at(-1)!.to).toBe(correo(ALUMNA));
    expect(correosMandados().at(-1)!.content).not.toContain(NUEVO);
  });

  it('el enlace sirve una sola vez', async () => {
    await pedir();
    const token = tokenDe(NUEVO);
    await confirmarCambioDeCorreo(token);

    await expect(confirmarCambioDeCorreo(token)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('pedirlo de nuevo anula el enlace anterior: así se corrige un correo mal escrito', async () => {
    await pedir(NUEVO);
    const equivocado = tokenDe(NUEVO);
    await pedir(NUEVO_2);

    await expect(confirmarCambioDeCorreo(equivocado)).rejects.toMatchObject({ statusCode: 404 });
    expect(await correoDeLaCuenta(ALUMNA)).toBe(correo(ALUMNA));

    await confirmarCambioDeCorreo(tokenDe(NUEVO_2));
    expect(await correoDeLaCuenta(ALUMNA)).toBe(NUEVO_2);
  });

  it('vencido, o con el secreto cambiado, no hace nada', async () => {
    await pedir();
    const token = tokenDe(NUEVO);

    await expect(confirmarCambioDeCorreo(`${ALUMNA}.${'x'.repeat(43)}`)).rejects.toMatchObject({ statusCode: 404 });
    await db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verification.identifier, `student-email-change:${ALUMNA}`));
    await expect(verCambioDeCorreo(token)).rejects.toMatchObject({ statusCode: 404 });
    await expect(confirmarCambioDeCorreo(token)).rejects.toMatchObject({ statusCode: 404 });
    expect(await correoDeLaCuenta(ALUMNA)).toBe(correo(ALUMNA));
  });

  it('si mientras tanto alguien abrió una cuenta con ese correo, no la pisa', async () => {
    await pedir();
    await db.update(user).set({ email: NUEVO }).where(eq(user.id, OTRO));

    await expect(confirmarCambioDeCorreo(tokenDe(NUEVO))).rejects.toMatchObject({ statusCode: 409 });
    expect(await correoDeLaCuenta(ALUMNA)).toBe(correo(ALUMNA));
  });

  it('antes de confirmar muestra la empresa y el correo viejo tapado', async () => {
    await pedir();

    expect(await verCambioDeCorreo(tokenDe(NUEVO))).toEqual({
      organizationName: `Empresa ${RUN}`,
      currentEmail: 'p0•••@test.local',
      newEmail: NUEVO
    });
  });
});
