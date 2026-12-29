import { sendEmail } from '@cio/email';

import { recordFailedDirectEmail } from '@db/queries/jobs/dead-letter-job';

/**
 * Los correos de la cuenta (contraseña, verificación) salen en el momento y no
 * por la cola: quien los pidió los está esperando. `sendEmail` no tira si el
 * servidor los rechaza, lo devuelve; sin mirarlo, la pantalla decía «te mandamos
 * un correo» y nadie se enteraba de que no había salido.
 */
export const enviarDirecto: typeof sendEmail = async (plantilla, config) => {
  const respuestas = await sendEmail(plantilla, config);
  const fallo = respuestas.find((respuesta) => !respuesta.success);

  if (fallo) {
    await recordFailedDirectEmail({ template: plantilla, to: String(config.to), error: fallo.error });
  }

  return respuestas;
};
