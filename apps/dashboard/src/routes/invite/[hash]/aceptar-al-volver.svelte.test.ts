import { get } from 'svelte/store';
import { render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';

import { page } from '$app/state';
import { profile } from '$lib/utils/store/user';

/**
 * La página de una invitación, cuando se vuelve de crear la cuenta.
 *
 * Se volvía acá y había que apretar «Aceptar» OTRA vez. Quien cerraba la pestaña
 * en ese momento quedaba con una cuenta sin empresa, y con el registro sólo por
 * invitación nada lo volvía a meter en la suya. Ahora el registro y el inicio de
 * sesión vuelven con `?aceptar=1`, y la página acepta sola — si el correo es el
 * invitado y la invitación sigue vigente.
 */

const falso = vi.hoisted(() => ({ accept: vi.fn(), goto: vi.fn(async () => {}) }));

vi.mock('$app/navigation', async (original) => ({
  ...(await original<typeof import('$app/navigation')>()),
  goto: falso.goto
}));

vi.mock('$lib/utils/services/api', async () => {
  const constantes = await vi.importActual<typeof import('$lib/utils/services/api/constants')>(
    '$lib/utils/services/api/constants'
  );
  const base = await vi.importActual<typeof import('$lib/utils/services/api/base.svelte')>(
    '$lib/utils/services/api/base.svelte'
  );

  return {
    ...constantes,
    BaseApi: base.BaseApi,
    BaseApiWithErrors: base.BaseApiWithErrors,
    getRequestBaseUrl: () => 'http://localhost/proxy',
    classroomio: { invite: { organization: { ':token': { accept: { $post: falso.accept } } } } }
  };
});

// «Cambiar de cuenta» no se prueba acá.
vi.mock('$lib/utils/functions/logout', () => ({ logout: vi.fn() }));

const { default: Pagina } = await import('./+page.svelte');

const PERFIL_VACIO = get(profile);
const URL_ORIGINAL = page.url;

const datos = (estado = 'ACTIVE') => ({
  token: 'token-de-prueba',
  currentOrg: null,
  invite: {
    invite: { status: estado, email: 'ana@ejemplo.test', roleId: 3 },
    organization: { name: 'Empresa cliente', siteName: 'cliente' }
  }
});

function volverA(camino: string, email?: string) {
  page.url = new URL(`http://localhost${camino}`);
  if (email) profile.set({ ...PERFIL_VACIO, id: 'persona-1', email });
}

beforeEach(() => {
  falso.accept.mockResolvedValue(
    new Response(JSON.stringify({ success: true, data: { redirectTo: '/lms' } }), { status: 200 })
  );
});

afterEach(() => {
  vi.clearAllMocks();
  profile.set(PERFIL_VACIO);
  page.url = URL_ORIGINAL;
});

describe('volver de crear la cuenta', () => {
  it('con la marca y el correo invitado, acepta sola', async () => {
    volverA('/invite/token-de-prueba?aceptar=1', 'ana@ejemplo.test');

    render(Pagina, { props: { data: datos() as never } });

    await waitFor(() => expect(falso.accept).toHaveBeenCalledTimes(1));
    expect(falso.accept.mock.calls[0][0]).toEqual({ param: { token: 'token-de-prueba' } });
  });

  it('espera a que llegue la sesión, que se carga después de montar', async () => {
    volverA('/invite/token-de-prueba?aceptar=1');

    render(Pagina, { props: { data: datos() as never } });
    await tick();
    expect(falso.accept).not.toHaveBeenCalled();

    profile.set({ ...PERFIL_VACIO, id: 'persona-1', email: 'ana@ejemplo.test' });

    await waitFor(() => expect(falso.accept).toHaveBeenCalledTimes(1));
  });

  it('sin la marca, espera el botón como siempre', async () => {
    volverA('/invite/token-de-prueba', 'ana@ejemplo.test');

    render(Pagina, { props: { data: datos() as never } });
    await tick();

    expect(falso.accept).not.toHaveBeenCalled();
  });

  it('con otro correo no intenta nada: su cartel ya explica por qué', async () => {
    volverA('/invite/token-de-prueba?aceptar=1', 'otra@ejemplo.test');
    render(Pagina, { props: { data: datos() as never } });
    await tick();

    expect(falso.accept).not.toHaveBeenCalled();
  });

  it('con la invitación vencida no intenta nada', async () => {
    volverA('/invite/token-de-prueba?aceptar=1', 'ana@ejemplo.test');
    render(Pagina, { props: { data: datos('EXPIRED') as never } });
    await tick();

    expect(falso.accept).not.toHaveBeenCalled();
  });
});

/**
 * Hay quien entra al Campus por el correo de la invitación, aunque la haya
 * aceptado hace meses. Ya con la sesión iniciada, la página le seguía ofreciendo
 * iniciarla: en producción (2026-12-28) un alumno puso la contraseña dos veces.
 */
describe('volver con la invitación ya aceptada', () => {
  const ofreceIniciarSesion = () => screen.queryByRole('link', { name: 'Iniciar sesión' });

  it('con la sesión iniciada va derecho a sus cursos', async () => {
    volverA('/invite/token-de-prueba?aceptar=1', 'ana@ejemplo.test');

    render(Pagina, { props: { data: datos('ACCEPTED') as never } });

    await waitFor(() => expect(falso.goto).toHaveBeenCalledWith('/lms'));
    expect(falso.goto).toHaveBeenCalledTimes(1);
    expect(falso.accept).not.toHaveBeenCalled();
    expect(ofreceIniciarSesion()).toBeNull();
  });

  it('también si la sesión llega después de montar', async () => {
    volverA('/invite/token-de-prueba');

    render(Pagina, { props: { data: datos('ACCEPTED') as never } });
    await tick();
    expect(falso.goto).not.toHaveBeenCalled();

    profile.set({ ...PERFIL_VACIO, id: 'persona-1', email: 'ana@ejemplo.test' });

    await waitFor(() => expect(falso.goto).toHaveBeenCalledWith('/lms'));
  });

  it('sin sesión, ofrece iniciarla', async () => {
    volverA('/invite/token-de-prueba');

    render(Pagina, { props: { data: datos('ACCEPTED') as never } });
    await tick();

    expect(falso.goto).not.toHaveBeenCalled();
    expect(ofreceIniciarSesion()).not.toBeNull();
  });

  it('con la sesión de OTRA persona no la manda a ningún lado: le dice de quién es y la deja cambiar', async () => {
    volverA('/invite/token-de-prueba', 'otra@ejemplo.test');

    render(Pagina, { props: { data: datos('ACCEPTED') as never } });
    await tick();

    expect(falso.goto).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cerrar sesión y continuar' })).toBeInTheDocument();
    expect(ofreceIniciarSesion()).toBeNull();
  });
});
