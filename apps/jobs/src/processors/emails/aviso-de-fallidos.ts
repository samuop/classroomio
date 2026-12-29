import { listFailedEmailsToNotify, markFailedEmailsNotified } from '@cio/db/queries';
import { listPlatformAdminEmails } from '@cio/db/queries/organization/platform-access';
import { enqueueEmailSend } from '@cio/jobs';
import { avisoDeCorreosFallidos, PLANTILLA_DEL_AVISO } from '@cio/utils/functions/correo-rebotado';

/** Lo más viejo ya no se avisa: sigue en la base, pero no es una novedad. */
const VENTANA_MS = 7 * 86_400_000;

/**
 * Le cuenta por correo a quien opera la plataforma qué correos no llegaron.
 *
 * El envío reintenta unas dos horas y después abandona. Hasta el 2026-12-29 eso
 * quedaba en una tabla que nadie miraba: dos invitaciones a direcciones mal
 * escritas se perdieron así, y quien las mandó creía que habían llegado.
 *
 * Una pasada junta todo lo nuevo en UN correo. Si el que no llega es este mismo
 * aviso, no se avisa de eso: sería un correo atrás del otro. Se ve en la campana.
 *
 * @returns cuántos correos fallidos se contaron.
 */
export async function avisarCorreosFallidos(): Promise<number> {
  const fallidos = await listFailedEmailsToNotify(new Date(Date.now() - VENTANA_MS).toISOString());
  if (fallidos.length === 0) return 0;

  const nuevos = fallidos.filter(({ payload }) => payload?.template !== PLANTILLA_DEL_AVISO);
  const operadores = nuevos.length > 0 ? await listPlatformAdminEmails() : [];

  if (operadores.length > 0) {
    const { subject, content } = avisoDeCorreosFallidos(nuevos);

    for (const to of operadores) {
      await enqueueEmailSend(
        { kind: 'raw', to, subject, content, template: PLANTILLA_DEL_AVISO },
        { idempotencyKey: `correos-fallidos:${nuevos[0].id}:${to}` }
      );
    }
  }

  await markFailedEmailsNotified(fallidos.map(({ id }) => id));

  return nuevos.length;
}
