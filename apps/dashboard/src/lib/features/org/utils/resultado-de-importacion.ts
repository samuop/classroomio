import { t } from '$lib/utils/functions/translations';
import type { AlreadyStudents, InviteOutcome } from '$features/people/utils/types';

import { mensajeDeDescartados } from './errores-de-importacion';
import type { ImportAudienceData } from './types';

export interface ResultadoDeImportacion {
  /** El cartel que aparece y se va. */
  aviso: string;
  tono: 'success' | 'info' | 'error';
  /** Los correos que quedaron afuera (mal escritos o del equipo), para devolverlos al cuadro. */
  descartados: string[];
  /** Por qué quedaron afuera; `null` si no quedó ninguno. */
  motivo: string | null;
  /** Quienes ya tenían cuenta y acceso: no se les manda nada, y la docente tiene que saberlo. */
  yaEstaban: AlreadyStudents | null;
}

/** Lo que cambió, sin nombrar lo que no: «0 invitaciones nuevas» se leía como un envío hecho. */
function loQueSeHizo(d: ImportAudienceData): string {
  const partes: string[] = [];

  if (d.imported > 0) partes.push(t.get('audience.import.done_new', { count: d.imported }));
  if (d.assigned > 0) partes.push(t.get('audience.import.done_assigned', { count: d.assigned }));
  if (d.pendingInvitesRenewed > 0) {
    partes.push(t.get('audience.import.done_renewed', { count: d.pendingInvitesRenewed }));
  }
  if (partes.length === 0) return '';

  return `${partes.join(', ')} (${t.get('audience.import.done_emails', { count: d.emailsSent })}).`;
}

/**
 * Lo que la docente lee después de cargar alumnos, igual para las tres pantallas
 * que cargan (curso, programa y alumnos).
 *
 * El caso que faltaba: quien YA es alumno. No se le manda ninguna invitación,
 * y la pantalla contestaba en verde «0 invitaciones nuevas… 0 correos enviados»
 * —o «Invitaciones enviadas», en los programas—. Se leía como un correo que no
 * llegaba, y la docente volvía a cargarlo.
 */
export function resultadoDeImportacion(d: ImportAudienceData): ResultadoDeImportacion {
  const hecho = loQueSeHizo(d);
  const partes = hecho ? [hecho] : [];
  const descartados = [...d.skippedInvalid, ...d.skippedStaff];
  const motivo = descartados.length > 0 ? mensajeDeDescartados(d.skippedInvalid, d.skippedStaff) : null;

  if (d.alreadyStudents.length > 0) {
    partes.push(t.get('audience.import.already_snackbar', { count: d.alreadyStudents.length }));
  }
  if (d.pendingInvitesKept > 0) {
    partes.push(t.get('audience.import.snackbar_kept', { count: d.pendingInvitesKept }));
  }
  if (motivo) partes.push(motivo);
  if (d.emailsFailed > 0) partes.push(t.get('audience.import.snackbar_emails_failed', { count: d.emailsFailed }));

  return {
    aviso: partes.join(' '),
    tono: d.emailsFailed > 0 || motivo ? 'error' : hecho ? 'success' : 'info',
    descartados,
    motivo,
    yaEstaban: d.alreadyStudents.length > 0 ? { emails: d.alreadyStudents, accessUrl: d.accessUrl } : null
  };
}

/** Lo que el cuadro de correos hace con ese resultado: vaciarse, o dejar los descartados y avisar. */
export function paraElCuadro({ descartados, motivo, yaEstaban }: ResultadoDeImportacion): InviteOutcome {
  if (descartados.length === 0 && !yaEstaban) return true;

  return { remaining: descartados.join('\n'), message: motivo ?? '', already: yaEstaban };
}
