import type { DismissFailedEmailRequest, FailedEmail, ListFailedEmailsRequest } from '../utils/types';
import { BaseApi, classroomio } from '$lib/utils/services/api';

import { snackbar } from '$features/ui/snackbar/store';

/** Los correos que la plataforma no pudo entregar, para la campana. */
class FailedEmailsApi extends BaseApi {
  emails = $state<FailedEmail[]>([]);
  /** De qué empresa son los que hay cargados: al cambiar de empresa se piden de nuevo. */
  private orgId: string | null = null;

  async load(orgId: string) {
    if (this.orgId !== orgId) {
      this.orgId = orgId;
      this.emails = [];
    }

    await this.execute<ListFailedEmailsRequest>({
      requestFn: () => classroomio.organization['failed-emails'].$get(),
      logContext: 'fetching failed emails',
      onSuccess: (response) => {
        if (this.orgId === orgId) this.emails = response.data;
      },
      // La campana no interrumpe por no poder cargarse: queda como estaba.
      onError: () => {}
    });
  }

  async dismiss(id: string) {
    await this.execute<DismissFailedEmailRequest>({
      requestFn: () => classroomio.organization['failed-emails'][':id'].dismiss.$post({ param: { id } }),
      logContext: 'dismissing failed email',
      onSuccess: () => {
        this.emails = this.emails.filter((email) => email.id !== id);
      },
      onError: () => {
        snackbar.error('notifications.dismiss_failed');
      }
    });
  }
}

export const failedEmailsApi = new FailedEmailsApi();
