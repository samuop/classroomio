/**
 * Lo que se le cuenta a una persona cuando un correo no llegó.
 *
 * El servidor contesta cosas como «550-The mail server could not deliver mail to
 * juan@gmail.co. The account or domain may not exist, they may be blacklisted».
 * Quien tiene que resolverlo necesita saber a quién no le llegó, qué correo era y
 * qué puede hacer.
 *
 * Vive acá porque lo usan la campana del panel (la API) y el aviso por correo al
 * operador (el proceso de trabajos).
 */

/** Qué correo era. Los mismos nombres que la pantalla «Correos automáticos». */
const NOMBRES: Record<string, string> = {
  studentOrgInvite: 'Invitación a la plataforma',
  studentCourseInvite: 'Invitación a un curso',
  inviteTeacher: 'Invitación al equipo',
  studentCourseWelcome: 'Acceso a un curso',
  studentProgramWelcome: 'Acceso a un programa',
  teacherCourseWelcome: 'Alta como docente de un curso',
  studentCourseCompletion: 'Curso completado',
  studentProvePayment: 'Pedido del comprobante de pago',
  teacherStudentBuyRequest: 'Pedido de compra de un curso',
  teacherStudentJoined: 'Un alumno se sumó al curso',
  newsfeedPost: 'Aviso nuevo en el muro',
  newsfeedComment: 'Comentario en el muro',
  programGoalReminder: 'Vencimiento de un objetivo',
  exerciseSubmitted: 'Un alumno entregó un ejercicio',
  submissionStatusChanged: 'Cambio de estado de una entrega',
  forgotPassword: 'Recuperar la contraseña',
  onPasswordReset: 'Cambio de contraseña',
  verifyEmail: 'Verificación del correo',
  studentEmailChange: 'Confirmación del correo nuevo de un alumno',
  studentEmailChanged: 'Aviso de cambio de correo, a la casilla anterior',
  welcome: 'Bienvenida',
  failedEmailsNotice: 'Aviso de correos que no llegaron'
};

/** La «plantilla» del aviso mismo: si rebota, no genera otro aviso. */
export const PLANTILLA_DEL_AVISO = 'failedEmailsNotice';

export function nombreDelCorreo(plantilla?: string | null, asunto?: string | null): string {
  return (plantilla && NOMBRES[plantilla]) || asunto?.trim() || 'Un correo';
}

/** El orden importa: «550 … rate limit exceeded» es un freno, no una dirección mal escrita. */
const MOTIVOS: ReadonlyArray<[RegExp, string]> = [
  [
    /rate|too many|exceeded|limit|throttl|try again later/i,
    'El servidor de correo frenó el envío por la cantidad. Probá de nuevo más tarde.'
  ],
  [/quota|mailbox (is )?full|over ?quota|insufficient storage|\b(452|552)\b/i, 'La casilla está llena.'],
  [
    /\b(535|534|530)\b|authenticat|invalid login|credentials/i,
    'El servidor de correo rechazó la cuenta de la plataforma: no está saliendo ningún correo.'
  ],
  [
    /\b(550|551|553|554|501)\b|not exist|unknown|no such|unavailable|could not deliver|recipients were rejected|invalid (recipient|address)/i,
    'La dirección no existe o no recibe correos.'
  ],
  [/ECONN|ENOTFOUND|ETIMEDOUT|timeout|socket|greeting|network/i, 'No se pudo conectar con el servidor de correo.']
];

export function motivoDelRebote(error?: string | null): string {
  return MOTIVOS.find(([patron]) => patron.test(error ?? ''))?.[1] ?? 'El servidor de correo no lo aceptó.';
}

const DOMINIOS_COMUNES = [
  'gmail.com',
  'hotmail.com',
  'hotmail.com.ar',
  'outlook.com',
  'outlook.com.ar',
  'yahoo.com',
  'yahoo.com.ar',
  'live.com',
  'live.com.ar',
  'icloud.com'
];

/** Cuántas letras hay que cambiar, sacar, agregar o intercambiar para ir de una a otra. */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);

      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }

  return d[a.length][b.length];
}

/** La dirección que probablemente quisieron escribir: `ana@gmail.co` → `ana@gmail.com`. */
export function correoParecido(correo: string): string | null {
  const [usuario, dominio] = correo.trim().toLowerCase().split('@');

  if (!usuario || !dominio || DOMINIOS_COMUNES.includes(dominio)) return null;

  const [parecido] = DOMINIOS_COMUNES.map((bueno) => ({ bueno, lejos: distancia(dominio, bueno) })).sort(
    (a, b) => a.lejos - b.lejos
  );

  return parecido.lejos <= 2 ? `${usuario}@${parecido.bueno}` : null;
}

export interface CorreoFallido {
  payload?: Record<string, unknown> | null;
  error?: { message?: string } | null;
}

const cadena = (valor: unknown) => (typeof valor === 'string' ? valor : null);

/** Lo mismo, en palabras de quien lo tiene que resolver. */
export function contarCorreoFallido({ payload, error }: CorreoFallido) {
  const para = cadena(payload?.to) ?? 'una dirección desconocida';

  return {
    para,
    correo: nombreDelCorreo(cadena(payload?.template), cadena(payload?.subject)),
    motivo: motivoDelRebote(error?.message),
    parecido: correoParecido(para)
  };
}

const html = (valor: string) =>
  valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** El correo que le llega a quien opera la plataforma. */
export function avisoDeCorreosFallidos(fallidos: ReadonlyArray<CorreoFallido & { organizationName?: string | null }>): {
  subject: string;
  content: string;
} {
  const uno = fallidos.length === 1;
  const filas = fallidos.map((fallido) => {
    const { para, correo, motivo, parecido } = contarCorreoFallido(fallido);
    const empresa = fallido.organizationName?.trim();

    return `<li><strong>${html(para)}</strong>${empresa ? ` (${html(empresa)})` : ''}: ${html(correo)}. ${motivo}${
      parecido ? ` ¿No será <strong>${html(parecido)}</strong>?` : ''
    }</li>`;
  });

  return {
    subject: uno ? 'Un correo no llegó' : `${fallidos.length} correos no llegaron`,
    content: `<p>${
      uno
        ? 'La plataforma intentó mandar este correo y no pudo'
        : 'La plataforma intentó mandar estos correos y no pudo'
    }:</p><ul>${filas.join('')}</ul><p>También ${
      uno ? 'lo ves' : 'los ves'
    } en la campana del panel, y ahí ${uno ? 'lo podés' : 'los podés'} dar por resuelto${uno ? '' : 's'}.</p>`
  };
}
