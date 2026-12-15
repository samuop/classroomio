/**
 * GET /public-api/v1/organization: la organización de la clave.
 *
 * La plataforma de RRHH guarda una clave por empresa cliente y no sabía a qué organización del Campus correspondía
 * cada una (la escribía a mano, como texto). Con esto la pregunta, y al entrar desde RRHH lleva a la persona a esa
 * organización (`/org/<siteName>`) y no a la primera de su lista. Devuelve sólo la organización de la clave: nunca
 * otra, y nada de sus miembros.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORG = '11111111-1111-4111-8111-111111111111';
const RAIZ = '22222222-2222-4222-8222-222222222222';
const getOrganizationById = vi.fn();

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: (...a: unknown[]) => getOrganizationById(...a)
}));
// La clave ya validada: el middleware deja la organización de la clave en el contexto
vi.mock('@api/middlewares/automation-key', () => ({
  automationKeyMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('orgId', ORG);
    await next();
  }
}));
vi.mock('@api/middlewares/automation-key-scopes', () => ({
  automationKeyScopesMiddleware: () => async (_c: unknown, next: () => Promise<void>) => next()
}));

const { v1OrganizationRouter } = await import('@api/routes/v1/organization');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('la organización de la clave', () => {
  it('su id, su nombre, su sitio y su raíz; nada más', async () => {
    getOrganizationById.mockResolvedValue({
      id: ORG,
      name: 'Cliente Norte',
      siteName: 'cliente-norte',
      parentOrganizationId: RAIZ,
      landingpage: { secreto: 'no sale' },
      customDomain: 'no sale'
    });

    const r = await v1OrganizationRouter.request('/');

    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      success: true,
      data: { id: ORG, name: 'Cliente Norte', siteName: 'cliente-norte', parentOrganizationId: RAIZ }
    });
    expect(getOrganizationById).toHaveBeenCalledWith(ORG);
  });

  it('una organización raíz, o sin sitio: null, no undefined', async () => {
    getOrganizationById.mockResolvedValue({ id: ORG, name: 'Consultora', siteName: undefined, parentOrganizationId: undefined });

    const r = await v1OrganizationRouter.request('/');

    expect((await r.json()).data).toEqual({ id: ORG, name: 'Consultora', siteName: null, parentOrganizationId: null });
  });

  it('una organización que ya no está: 404', async () => {
    getOrganizationById.mockResolvedValue(null);

    expect((await v1OrganizationRouter.request('/')).status).toBe(404);
  });
});
