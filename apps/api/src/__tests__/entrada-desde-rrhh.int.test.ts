/**
 * La entrada desde RRHH contra Postgres de verdad: a quién le da un código, y
 * que el código sirva una sola vez y por poco tiempo.
 *
 * Contra la base y no con mocks, porque lo que decide son consultas: quién es
 * miembro de qué empresa, qué empresa es hija de cuál, y que canjear un código
 * lo borre en la misma operación.
 *
 * Se corren con `pnpm --filter @cio/api test:db`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

import { PLATFORM_ROLE, ROLE } from '@cio/utils/constants';
import { db, inArray, like, organization, organizationmember, profile, user, verification } from '@cio/db/drizzle';
import {
  HANDOFF_TTL_MS,
  HandoffError,
  actorDelPuente,
  canjearCodigoDeEntrada,
  emitirCodigoDeEntrada,
  organizacionDelPuente,
  organizacionesDelPuente,
  type ConfigDelPuente
} from '@cio/db/auth/rrhh-handoff';

const RUN = randomUUID().slice(0, 8);
const correo = (quien: string) => `${quien}-${RUN}@test.local`;

// La consultora habilitada, una empresa cliente suya, y otra empresa del Campus que no tiene nada que ver.
const CONSULTORA = randomUUID();
const CLIENTE = randomUUID();
const OTRA = randomUUID();
// Una cliente que la consultora dio de baja, y una nieta (el árbol tiene un solo nivel).
const DADA_DE_BAJA = randomUUID();
const NIETA = randomUUID();

const DEL_EQUIPO = randomUUID();
const EMPLEADO = randomUUID();
const DE_OTRA = randomUUID();
const OPERADOR = randomUUID();
const BLOQUEADO = randomUUID();
const DE_LA_BAJA = randomUUID();
const PERSONAS = [DEL_EQUIPO, EMPLEADO, DE_OTRA, OPERADOR, BLOQUEADO, DE_LA_BAJA];

const config: ConfigDelPuente = { secreto: 'x'.repeat(64), raices: [CONSULTORA] };

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  try {
    await promesa;
    return '(no falló)';
  } catch (error) {
    return error instanceof HandoffError ? error.code : `(otro error: ${String(error)})`;
  }
}

async function limpiar() {
  await db
    .delete(organizationmember)
    .where(inArray(organizationmember.organizationId, [CONSULTORA, CLIENTE, OTRA, DADA_DE_BAJA, NIETA]));
  await db.delete(organization).where(inArray(organization.id, [NIETA]));
  await db.delete(organization).where(inArray(organization.id, [CLIENTE, OTRA, DADA_DE_BAJA]));
  await db.delete(organization).where(inArray(organization.id, [CONSULTORA]));
  await db.delete(profile).where(inArray(profile.id, PERSONAS));
  await db.delete(user).where(inArray(user.id, PERSONAS));
}

beforeAll(async () => {
  try {
    await db.select({ id: user.id }).from(user).limit(1);
  } catch (error) {
    throw new Error(
      'No se pudo hablar con Postgres. Levantá la base y sincronizá el schema:\n' +
        '  docker compose -f docker/docker-compose.yaml up -d postgres\n' +
        '  pnpm --filter @cio/db db:setup\n' +
        `Detalle: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  await db.insert(user).values([
    { id: DEL_EQUIPO, name: 'Del equipo', email: correo('equipo'), role: 'user' },
    { id: EMPLEADO, name: 'Empleado', email: correo('empleado'), role: 'user' },
    { id: DE_OTRA, name: 'De otra', email: correo('de-otra'), role: 'user' },
    { id: OPERADOR, name: 'Operador', email: correo('operador'), role: PLATFORM_ROLE.ADMIN },
    { id: BLOQUEADO, name: 'Bloqueado', email: correo('bloqueado'), role: 'user', banned: true },
    { id: DE_LA_BAJA, name: 'De la baja', email: correo('de-la-baja'), role: 'user' }
  ]);
  await db.insert(profile).values(
    PERSONAS.map((id, i) => ({ id, fullname: `Persona ${i}`, username: `rrhh-${RUN}-p${i}`, email: `p${i}-${RUN}@test.local` }))
  );

  await db.insert(organization).values([{ id: CONSULTORA, name: `Consultora ${RUN}`, siteName: `rrhh-c-${RUN}` }]);
  await db.insert(organization).values([
    { id: CLIENTE, name: `Cliente ${RUN}`, siteName: `rrhh-h-${RUN}`, parentOrganizationId: CONSULTORA },
    { id: OTRA, name: `Otra ${RUN}`, siteName: `rrhh-o-${RUN}` },
    {
      id: DADA_DE_BAJA,
      name: `De baja ${RUN}`,
      siteName: `rrhh-b-${RUN}`,
      parentOrganizationId: CONSULTORA,
      deletedAt: new Date().toISOString()
    }
  ]);
  await db
    .insert(organization)
    .values([{ id: NIETA, name: `Nieta ${RUN}`, siteName: `rrhh-n-${RUN}`, parentOrganizationId: CLIENTE }]);

  await db.insert(organizationmember).values([
    // Primero un alumno de la consultora: RRHH actúa a nombre de un administrador, no del primero que llegó.
    { organizationId: CONSULTORA, profileId: BLOQUEADO, roleId: ROLE.STUDENT, email: correo('bloqueado') },
    { organizationId: CONSULTORA, profileId: DEL_EQUIPO, roleId: ROLE.ADMIN, email: correo('equipo') },
    { organizationId: CLIENTE, profileId: EMPLEADO, roleId: ROLE.STUDENT, email: correo('empleado') },
    { organizationId: OTRA, profileId: DE_OTRA, roleId: ROLE.ADMIN, email: correo('de-otra') },
    // El operador y el bloqueado SON miembros de la consultora: los frena otra cosa.
    { organizationId: CONSULTORA, profileId: OPERADOR, roleId: ROLE.ADMIN, email: correo('operador') },
    { organizationId: DADA_DE_BAJA, profileId: DE_LA_BAJA, roleId: ROLE.STUDENT, email: correo('de-la-baja') }
  ]);
});

afterAll(async () => {
  await limpiar();
});

describe('a quién le da un código', () => {
  it('al equipo de la consultora habilitada, y con su correo en cualquier forma', async () => {
    const { codigo, venceAt } = await emitirCodigoDeEntrada(`  ${correo('equipo').toUpperCase()} `, config);

    expect(codigo.length).toBeGreaterThanOrEqual(40);
    expect(venceAt.getTime() - Date.now()).toBeLessThanOrEqual(HANDOFF_TTL_MS);
  });

  it('a la gente de una empresa cliente de esa consultora', async () => {
    await expect(emitirCodigoDeEntrada(correo('empleado'), config)).resolves.toBeTruthy();
  });

  it('a nadie de otra empresa del Campus, aunque el secreto sea el bueno', async () => {
    expect(await codigoDeError(emitirCodigoDeEntrada(correo('de-otra'), config))).toBe('NOT_IN_TREE');
  });

  it('nunca al operador de la plataforma, aunque sea miembro de la consultora', async () => {
    expect(await codigoDeError(emitirCodigoDeEntrada(correo('operador'), config))).toBe('PRIVILEGED_ACCOUNT');
  });

  it('nunca a una cuenta bloqueada', async () => {
    expect(await codigoDeError(emitirCodigoDeEntrada(correo('bloqueado'), config))).toBe('PRIVILEGED_ACCOUNT');
  });

  it('no crea cuentas: un correo sin cuenta no entra', async () => {
    expect(await codigoDeError(emitirCodigoDeEntrada(correo('nadie'), config))).toBe('NO_ACCOUNT');
  });

  it('a nadie que sólo es de una empresa que la consultora dio de baja', async () => {
    expect(await codigoDeError(emitirCodigoDeEntrada(correo('de-la-baja'), config))).toBe('NOT_IN_TREE');
  });
});

describe('las empresas que RRHH puede conectar', () => {
  it('la consultora y sus clientes vivos; ni una dada de baja, ni una nieta, ni otra empresa', async () => {
    const ids = (await organizacionesDelPuente(config)).map((o) => o.id);

    expect(ids).toEqual([CONSULTORA, CLIENTE]);
  });

  it('una por id: sólo si es del árbol y está viva', async () => {
    expect(await organizacionDelPuente(CLIENTE, config)).toMatchObject({
      id: CLIENTE,
      siteName: `rrhh-h-${RUN}`,
      parentOrganizationId: CONSULTORA
    });
    expect(await organizacionDelPuente(CONSULTORA, config)).toMatchObject({ id: CONSULTORA, parentOrganizationId: null });

    for (const fuera of [OTRA, DADA_DE_BAJA, NIETA, randomUUID(), 'no-es-un-id', '', undefined]) {
      expect(await organizacionDelPuente(fuera, config)).toBeNull();
    }
  });

  it('RRHH actúa a nombre del primer administrador de la consultora, en ella y en sus clientes', async () => {
    const consultora = await organizacionDelPuente(CONSULTORA, config);
    const cliente = await organizacionDelPuente(CLIENTE, config);

    expect(await actorDelPuente(consultora!)).toBe(DEL_EQUIPO);
    expect(await actorDelPuente(cliente!)).toBe(DEL_EQUIPO);
  });
});

describe('el código', () => {
  it('sirve una sola vez, para la persona a la que se le dio', async () => {
    const { codigo } = await emitirCodigoDeEntrada(correo('empleado'), config);

    expect(await canjearCodigoDeEntrada(codigo)).toEqual({ userId: EMPLEADO });
    expect(await canjearCodigoDeEntrada(codigo)).toBeNull();
  });

  it('vencido no sirve', async () => {
    const { codigo } = await emitirCodigoDeEntrada(correo('empleado'), config);
    const despues = new Date(Date.now() + HANDOFF_TTL_MS + 1_000);

    expect(await canjearCodigoDeEntrada(codigo, despues)).toBeNull();
  });

  it('se guarda sólo su hash: el código no está en la base', async () => {
    const { codigo } = await emitirCodigoDeEntrada(correo('equipo'), config);
    const filas = await db
      .select({ identifier: verification.identifier, value: verification.value })
      .from(verification)
      .where(like(verification.identifier, 'rrhh-handoff:%'));

    expect(filas.length).toBeGreaterThan(0);
    expect(filas.some((fila) => fila.identifier.includes(codigo) || fila.value.includes(codigo))).toBe(false);
  });

  it('uno inventado no sirve', async () => {
    expect(await canjearCodigoDeEntrada('inventado')).toBeNull();
    expect(await canjearCodigoDeEntrada('')).toBeNull();
  });
});
