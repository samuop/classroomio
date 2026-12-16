import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RRHH habla con la API pública con el secreto del puente, sin una clave por
 * empresa: lo que abre ese secreto, lo que no, y que la clave de siempre siga
 * andando igual. La base está simulada: qué empresas son del árbol lo prueba
 * `entrada-desde-rrhh.int.test.ts` contra Postgres.
 */

const SECRETO = 's'.repeat(64);
const CONSULTORA = '11111111-2222-4333-8444-555555555555';
const CLIENTE = '22222222-3333-4444-8555-666666666666';
const ADMIN = '33333333-4444-4555-8666-777777777777';

const organizacionDelPuente = vi.fn();
const actorDelPuente = vi.fn();
const organizacionesDelPuente = vi.fn();

vi.mock('@cio/db/auth/rrhh-handoff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cio/db/auth/rrhh-handoff')>()),
  organizacionDelPuente: (...args: unknown[]) => organizacionDelPuente(...args),
  actorDelPuente: (...args: unknown[]) => actorDelPuente(...args),
  organizacionesDelPuente: (...args: unknown[]) => organizacionesDelPuente(...args)
}));

// La clave de siempre: si llega acá, la deja pasar como su empresa.
vi.mock('@api/middlewares/automation-key', () => ({
  automationKeyMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'la-de-la-clave');
    c.set('actorId', 'quien-creo-la-clave');
    c.set('automationKey', { scopes: ['public_api:*'] });
    await next();
  }
}));

const { Hono } = await import('hono');
const { publicApiAuthMiddleware } = await import('@api/middlewares/public-api-auth');
const { internalRrhhRouter } = await import('@api/routes/internal/rrhh');

const app = new Hono().get('/v1/algo', publicApiAuthMiddleware, (c) =>
  c.json({
    orgId: c.get('orgId'),
    actorId: c.get('actorId'),
    scopes: (c.get('automationKey') as { scopes: string[] } | undefined)?.scopes ?? null
  })
);
const interna = new Hono().route('/internal/rrhh', internalRrhhRouter);

const pedir = (headers: Record<string, string>) => app.request('/v1/algo', { headers });
const conSecreto = (org?: string) => ({
  Authorization: `Bearer ${SECRETO}`,
  ...(org !== undefined && { 'X-Organization-Id': org })
});

const entorno = { ...process.env };

beforeEach(() => {
  process.env.RRHH_HANDOFF_SECRET = SECRETO;
  process.env.RRHH_HANDOFF_ORG_IDS = CONSULTORA;
  organizacionDelPuente.mockImplementation(async (id: string) =>
    id === CLIENTE ? { id: CLIENTE, name: 'Cliente', siteName: 'cliente', parentOrganizationId: CONSULTORA } : null
  );
  actorDelPuente.mockResolvedValue(ADMIN);
  organizacionesDelPuente.mockResolvedValue([]);
});

afterEach(() => {
  process.env = { ...entorno };
  vi.clearAllMocks();
});

describe('la API pública con el secreto del puente', () => {
  it('abre la empresa del árbol que se pide, a nombre del administrador de la consultora, sólo con la API pública', async () => {
    const r = await pedir(conSecreto(CLIENTE));

    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ orgId: CLIENTE, actorId: ADMIN, scopes: ['public_api:*'] });
  });

  it('una empresa que no es del árbol, o que se dio de baja, no se abre', async () => {
    const r = await pedir(conSecreto('99999999-9999-4999-8999-999999999999'));

    expect(r.status).toBe(403);
    expect(organizacionDelPuente).toHaveBeenCalledWith('99999999-9999-4999-8999-999999999999', expect.anything());
  });

  it('sin decir qué empresa, no abre ninguna', async () => {
    const r = await pedir(conSecreto());

    expect(r.status).toBe(403);
  });

  it('si la consultora no tiene administrador, no hay a nombre de quién actuar: no se abre', async () => {
    actorDelPuente.mockResolvedValue(null);

    expect((await pedir(conSecreto(CLIENTE))).status).toBe(403);
  });

  it('con el puente apagado, el secreto no es nada: va a la puerta de las claves', async () => {
    delete process.env.RRHH_HANDOFF_ORG_IDS;

    const r = await pedir(conSecreto(CLIENTE));

    expect(await r.json()).toMatchObject({ orgId: 'la-de-la-clave' });
    expect(organizacionDelPuente).not.toHaveBeenCalled();
  });

  it('una clave de empresa sigue andando como siempre, aunque diga otra empresa en el encabezado', async () => {
    const r = await pedir({ Authorization: 'Bearer cio_api_unaclave', 'X-Organization-Id': CLIENTE });

    expect(await r.json()).toEqual({ orgId: 'la-de-la-clave', actorId: 'quien-creo-la-clave', scopes: ['public_api:*'] });
    expect(organizacionDelPuente).not.toHaveBeenCalled();
  });
});

describe('GET /internal/rrhh/organizations', () => {
  const lista = [
    { id: CONSULTORA, name: 'Consultora', siteName: 'consultora', parentOrganizationId: null },
    { id: CLIENTE, name: 'Cliente', siteName: 'cliente', parentOrganizationId: CONSULTORA }
  ];

  it('con el secreto, las empresas del árbol', async () => {
    organizacionesDelPuente.mockResolvedValue(lista);

    const r = await interna.request('/internal/rrhh/organizations', { headers: { Authorization: `Bearer ${SECRETO}` } });

    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ success: true, data: lista });
  });

  it('con otro secreto, 401, sin mirar la base', async () => {
    const r = await interna.request('/internal/rrhh/organizations', { headers: { Authorization: 'Bearer otro' } });

    expect(r.status).toBe(401);
    expect(organizacionesDelPuente).not.toHaveBeenCalled();
  });

  it('con el puente apagado, la ruta no existe', async () => {
    delete process.env.RRHH_HANDOFF_SECRET;

    const r = await interna.request('/internal/rrhh/organizations', { headers: { Authorization: `Bearer ${SECRETO}` } });

    expect(r.status).toBe(404);
  });
});
