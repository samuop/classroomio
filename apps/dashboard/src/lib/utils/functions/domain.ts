import { mensajeEnEspanol } from '$lib/utils/services/api/mensaje-en-espanol';
import { tryParseApiErrorBody } from '$lib/utils/services/api/parse-api-error-body';
import type { DomainRequestData } from '$features/org/utils/types';
import { orgApi } from '$features/org/api/org.svelte';

export const sanitizeDomain = (domain: string) => {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .replace(/\.$/, '');
};

export async function sendDomainRequest(
  action: 'connect' | 'refresh' | 'remove',
  domain: string
): Promise<{ success: boolean; data?: DomainRequestData; message?: string }> {
  const response = await orgApi.sendDomainRequest(action, domain);

  if (orgApi.success && response?.data) {
    return {
      success: true,
      data: response.data
    };
  }

  // `orgApi.error` es el cuerpo de la respuesta, en JSON.
  const cuerpo = tryParseApiErrorBody(orgApi.error);

  return {
    success: false,
    message: mensajeEnEspanol(cuerpo?.error, cuerpo?.code)
  };
}
