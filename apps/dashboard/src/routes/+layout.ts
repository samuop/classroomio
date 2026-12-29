import { IDIOMA } from '@cio/utils/constants';
import { loadTranslations } from '$lib/utils/functions/translations';

export const load = async ({ url, data }) => {
  // El idioma no depende de la persona ni del navegador: hay uno. Antes una cookie
  // vieja con 'en' alcanzaba para ver toda la interfaz en inglés.
  await loadTranslations(IDIOMA, url.pathname); // keep this just before the `return`

  return data ?? {};
};
