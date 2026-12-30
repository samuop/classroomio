import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';

import { ApiError } from '$lib/utils/services/api/types';

/**
 * Cambiar el correo de un alumno que perdió la casilla: el diálogo del
 * administrador y la página donde la persona lo confirma. Lo único falso es el
 * transporte.
 */

const falso = vi.hoisted(() => ({ request: vi.fn(), preview: vi.fn(), confirm: vi.fn(), goto: vi.fn() }));

vi.mock('$app/navigation', () => ({ goto: falso.goto }));
vi.mock('$lib/utils/services/api', async () => {
  const constantes = await vi.importActual<typeof import('$lib/utils/services/api/constants')>(
    '$lib/utils/services/api/constants'
  );
  const base = await vi.importActual<typeof import('$lib/utils/services/api/base.svelte')>(
    '$lib/utils/services/api/base.svelte'
  );

  return {
    sinReintento: constantes.sinReintento,
    BaseApi: base.BaseApi,
    BaseApiWithErrors: base.BaseApiWithErrors,
    classroomio: {
      'email-change': {
        request: { ':memberId': { $post: falso.request } },
        preview: { $post: falso.preview },
        confirm: { $post: falso.confirm }
      }
    }
  };
});

const { default: ChangeEmailDialog } = await import('./change-email-dialog.svelte');
const { default: ConfirmPage } = await import('../../../../routes/(auth)/change-email/+page.svelte');

const respuesta = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });
const rechazo = (status: number, error: string) =>
  new ApiError(JSON.stringify({ success: false, error, code: 'X' }), status, 'x');

const ALUMNA = { id: 123, profileId: 'p-1', name: 'Ana', email: 'vieja@ejemplo.test' };
const TOKEN = `${'a'.repeat(36)}.${'b'.repeat(43)}`;

beforeEach(() => vi.clearAllMocks());

describe('el administrador pide el cambio', () => {
  const abrir = (onRequested = vi.fn()) => {
    render(ChangeEmailDialog, { props: { open: true, member: ALUMNA, onRequested } as never });
    return onRequested;
  };
  const mandar = async (correo: string) => {
    await fireEvent.input(await screen.findByRole('textbox'), { target: { value: correo } });
    await fireEvent.click(screen.getByRole('button', { name: 'Mandar confirmación' }));
  };

  it('manda la confirmación al correo nuevo y dice que todavía no cambió nada', async () => {
    falso.request.mockResolvedValue(respuesta({ to: 'nueva@ejemplo.test', revokedInvites: 0 }));
    const onRequested = abrir();

    await mandar(' nueva@ejemplo.test ');

    expect(await screen.findByText(/Le mandamos un enlace a nueva@ejemplo.test/)).toBeInTheDocument();
    expect(falso.request.mock.calls[0][0]).toEqual({
      param: { memberId: '123' },
      json: { email: 'nueva@ejemplo.test' }
    });
    expect(falso.request.mock.calls[0][1]).toEqual({ init: { retries: 0 } });
    expect(screen.queryByText(/tenía una invitación pendiente/)).not.toBeInTheDocument();
    expect(onRequested).not.toHaveBeenCalled();
  });

  it('si anuló una invitación pendiente, lo cuenta y refresca la lista', async () => {
    falso.request.mockResolvedValue(respuesta({ to: 'nueva@ejemplo.test', revokedInvites: 1 }));
    const onRequested = abrir();

    await mandar('nueva@ejemplo.test');

    expect(await screen.findByText(/tenía una invitación pendiente y la anulamos/)).toBeInTheDocument();
    expect(onRequested).toHaveBeenCalledOnce();
  });

  it('si no se puede, dice por qué y deja corregir', async () => {
    falso.request.mockRejectedValue(rechazo(409, 'Ese correo ya tiene otra cuenta en la plataforma.'));
    abrir();

    await mandar('otra@ejemplo.test');

    expect(await screen.findByText('Ese correo ya tiene otra cuenta en la plataforma.')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('otra@ejemplo.test');
  });
});

describe('la persona lo confirma', () => {
  const abrir = () => {
    window.location.hash = `#${TOKEN}`;
    render(ConfirmPage);
  };
  const CAMBIO = { organizationName: 'Empresa', currentEmail: 'vi•••@ejemplo.test', newEmail: 'nueva@ejemplo.test' };

  it('abrir el enlace no cambia nada: hay que apretar el botón', async () => {
    falso.preview.mockResolvedValue(respuesta(CAMBIO));
    falso.confirm.mockResolvedValue(respuesta({ email: 'nueva@ejemplo.test' }));
    abrir();

    const boton = await screen.findByRole('button', { name: 'Confirmar mi correo' });
    expect(falso.preview.mock.calls[0][0]).toEqual({ json: { token: TOKEN } });
    expect(falso.confirm).not.toHaveBeenCalled();
    expect(screen.getByText(/Tu cuenta de Empresa usa vi•••@ejemplo.test/)).toBeInTheDocument();

    await fireEvent.click(boton);

    expect(await screen.findByText('Listo, tu correo cambió')).toBeInTheDocument();
    expect(falso.confirm).toHaveBeenCalledWith({ json: { token: TOKEN } }, { init: { retries: 0 } });
    await fireEvent.click(screen.getByRole('button', { name: 'No me acuerdo la contraseña' }));
    await waitFor(() => expect(falso.goto).toHaveBeenCalledWith('/forgot'));
  });

  it('un enlace vencido lo dice, y no ofrece confirmar', async () => {
    falso.preview.mockRejectedValue(rechazo(404, 'Este enlace ya no sirve: venció, ya se usó o se pidió otro.'));
    abrir();

    expect(await screen.findByText('No se puede usar este enlace')).toBeInTheDocument();
    expect(screen.getByText(/Este enlace ya no sirve/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar mi correo' })).not.toBeInTheDocument();
  });
});
