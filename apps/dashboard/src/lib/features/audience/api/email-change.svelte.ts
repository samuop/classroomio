import { BaseApi, classroomio, sinReintento, type InferResponseType } from '$lib/utils/services/api';
import { mensajeEnEspanol } from '$lib/utils/services/api/mensaje-en-espanol';

type EmailChangeRoutes = (typeof classroomio)['email-change'];
type RequestEmailChange = EmailChangeRoutes['request'][':memberId']['$post'];
type PreviewEmailChange = EmailChangeRoutes['preview']['$post'];
type ConfirmEmailChange = EmailChangeRoutes['confirm']['$post'];

export type EmailChangePreview = Extract<InferResponseType<PreviewEmailChange>, { success: true }>['data'];

/** El cambio de correo de un alumno: lo pide un administrador y lo confirma la persona. */
class EmailChangeApi extends BaseApi {
  /** Por qué no se pudo, para mostrarlo tal cual. La API contesta estos motivos en español. */
  message = $state('');

  private explicar = (result: unknown) => {
    const { error, message } = (typeof result === 'object' && result ? result : { error: result }) as {
      error?: unknown;
      message?: unknown;
    };
    const motivo = error ?? message;
    this.message = mensajeEnEspanol(typeof motivo === 'string' ? motivo : '');
  };

  async request(memberId: number, email: string) {
    this.message = '';
    const response = await this.execute<RequestEmailChange>({
      requestFn: () =>
        classroomio['email-change'].request[':memberId'].$post(
          { param: { memberId: String(memberId) }, json: { email } },
          sinReintento()
        ),
      logContext: 'requesting student email change',
      onError: this.explicar
    });

    return response?.data;
  }

  async preview(token: string) {
    this.message = '';
    const response = await this.execute<PreviewEmailChange>({
      requestFn: () => classroomio['email-change'].preview.$post({ json: { token } }),
      logContext: 'reading email change link',
      onError: this.explicar
    });

    return response?.data;
  }

  /** Sin reintento: el enlace sirve una vez, y el segundo intento contestaría que ya se usó. */
  async confirm(token: string) {
    this.message = '';
    const response = await this.execute<ConfirmEmailChange>({
      requestFn: () => classroomio['email-change'].confirm.$post({ json: { token } }, sinReintento()),
      logContext: 'confirming email change',
      onError: this.explicar
    });

    return response?.data;
  }
}

export const emailChangeApi = new EmailChangeApi();
