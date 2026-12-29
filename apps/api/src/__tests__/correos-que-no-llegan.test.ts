import {
  avisoDeCorreosFallidos,
  contarCorreoFallido,
  correoParecido,
  motivoDelRebote,
  nombreDelCorreo
} from '@cio/utils/functions/correo-rebotado';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { correosFallidosService, darPorVistoCorreoFallidoService } from '@api/services/organization/failed-emails';

const { listFailedEmails, dismissFailedEmail } = vi.hoisted(() => ({
  listFailedEmails: vi.fn(),
  dismissFailedEmail: vi.fn()
}));

vi.mock('@cio/db/queries', () => ({ listFailedEmails, dismissFailedEmail }));

/**
 * Que un correo que no llegó se note, y que cada uno vea sólo los suyos.
 *
 * Hasta el 2026-12-29 quedaban en una tabla que nadie miraba: quien invitaba a una
 * dirección mal escrita creía que la invitación había llegado.
 */
const RECHAZO = {
  payload: { to: 'ana@gmail.co', template: 'studentCourseInvite', subject: 'Te invitaron' },
  error: {
    message: 'Message failed: 550-The mail server could not deliver mail to ana@gmail.co. The account may not exist'
  }
};

describe('el motivo, en palabras', () => {
  it.each([
    ['550 5.1.1 The email account that you tried to reach does not exist', /no existe o no recibe/],
    ['550-The mail server could not deliver mail to x@y.co', /no existe o no recibe/],
    ['552 5.2.2 Mailbox full', /casilla está llena/],
    ['452 4.2.2 The recipient is over quota', /casilla está llena/],
    // Un 550 también puede ser un freno: no hay que decirle a nadie que corrija la dirección.
    ['550 Your account has exceeded the rate limit of 100 messages', /frenó el envío/],
    ['Invalid login: 535 5.7.8 Error: authentication failed', /no está saliendo ningún correo/],
    ['connect ECONNREFUSED 10.0.0.1:465', /No se pudo conectar/],
    ['algo que nunca vimos', /no lo aceptó/],
    [undefined, /no lo aceptó/]
  ])('%s', (error, motivo) => {
    expect(motivoDelRebote(error)).toMatch(motivo);
  });
});

describe('la dirección que quisieron escribir', () => {
  it.each([
    ['ana@gmail.co', 'ana@gmail.com'],
    ['ana@gmial.com', 'ana@gmail.com'],
    ['Ana@Hotmial.com', 'ana@hotmail.com'],
    ['ana@outlok.com', 'ana@outlook.com'],
    ['ana@yahoo.com.a', 'ana@yahoo.com.ar']
  ])('%s → %s', (escrita, probable) => {
    expect(correoParecido(escrita)).toBe(probable);
  });

  it.each(['ana@gmail.com', 'ana@empresa.com.ar', 'ana@academia.org', 'sin-arroba', ''])(
    '%s no se corrige',
    (correo) => {
      expect(correoParecido(correo)).toBeNull();
    }
  );
});

describe('qué correo era', () => {
  it('por su plantilla, por su asunto, o en general', () => {
    expect(nombreDelCorreo('studentOrgInvite', 'Otro')).toBe('Invitación a la plataforma');
    expect(nombreDelCorreo('una-que-no-existe', 'Novedades')).toBe('Novedades');
    expect(nombreDelCorreo(null, ' ')).toBe('Un correo');
  });
});

describe('el aviso a quien opera la plataforma', () => {
  it('junta todo en uno, con a quién, qué era, por qué y la sugerencia', () => {
    const { subject, content } = avisoDeCorreosFallidos([
      { ...RECHAZO, organizationName: 'Academia Ejemplo ' },
      { payload: { to: 'beto@empresa.com', subject: 'Hola' }, error: { message: '552 Mailbox full' } }
    ]);

    expect(subject).toBe('2 correos no llegaron');
    expect(content).toContain('ana@gmail.co</strong> (Academia Ejemplo): Invitación a un curso.');
    expect(content).toContain('ana@gmail.com');
    expect(content).toContain('beto@empresa.com');
    expect(content).toContain('La casilla está llena');
  });

  it('uno solo va en singular, y nada de lo que escribió la gente entra como HTML', () => {
    const { subject, content } = avisoDeCorreosFallidos([
      { payload: { to: '<img src=x>@a.com', subject: '<script>1</script>' }, organizationName: '<b>X</b>' }
    ]);

    expect(subject).toBe('Un correo no llegó');
    expect(content).not.toMatch(/<img|<script|<b>/);
  });
});

describe('la campana', () => {
  const fila = { id: 'c1', createdAt: '2026-12-29T03:00:00.000Z', ...RECHAZO };

  beforeEach(() => {
    vi.clearAllMocks();
    dismissFailedEmail.mockResolvedValue(true);
    listFailedEmails.mockResolvedValue([
      { ...fila, organizationId: 'madre', organizationName: 'Consultora' },
      { ...fila, id: 'c2', organizationId: 'hija', organizationName: 'Cliente' },
      { ...fila, id: 'c3', organizationId: null, organizationName: null }
    ]);
  });

  it('quien administra una empresa pregunta sólo por la suya (y sus hijas); quien opera, por todas', async () => {
    await correosFallidosService('madre', null);
    await correosFallidosService('madre', 'user');
    await correosFallidosService('madre', 'platformAdmin');

    expect(listFailedEmails.mock.calls.map(([alcance]) => alcance)).toEqual([
      { orgId: 'madre' },
      { orgId: 'madre' },
      'todas'
    ]);
  });

  it('dice de qué empresa es sólo cuando no es la que se está mirando, y no muestra el error crudo', async () => {
    const correos = await correosFallidosService('madre', null);

    expect(correos.map(({ empresa }) => empresa)).toEqual([null, 'Cliente', null]);
    expect(correos[0]).toEqual({
      id: 'c1',
      ...contarCorreoFallido(RECHAZO),
      empresa: null,
      createdAt: fila.createdAt
    });
    expect(JSON.stringify(correos)).not.toContain('mail server');
  });

  it('dar por visto uno que no es suyo contesta 404, no un «listo»', async () => {
    dismissFailedEmail.mockResolvedValue(false);

    await expect(darPorVistoCorreoFallidoService('c9', 'madre', null)).rejects.toMatchObject({ statusCode: 404 });
    expect(dismissFailedEmail).toHaveBeenCalledWith('c9', { orgId: 'madre' });

    dismissFailedEmail.mockResolvedValue(true);
    await expect(darPorVistoCorreoFallidoService('c1', 'madre', 'platformAdmin')).resolves.toBeUndefined();
    expect(dismissFailedEmail).toHaveBeenLastCalledWith('c1', 'todas');
  });
});
