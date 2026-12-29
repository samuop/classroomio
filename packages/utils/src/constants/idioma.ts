/**
 * El idioma de la plataforma. Hay uno solo: español.
 *
 * El proyecto original traía diez, y cada lección tenía una versión por idioma.
 * Nadie los usaba, y costaron tres incidentes en producción, siempre por lo
 * mismo: algo se guardaba o se buscaba en inglés —el valor por defecto— y la
 * lección, escrita en español, «no existía».
 *
 * - 2026-08-10: la búsqueda del tutor indexaba en un idioma y buscaba en otro.
 * - 2026-09-13: el tutor leía vacías las lecciones y no contestaba.
 * - 2026-12-18: una lección creada a mano se guardaba como inglés; al pedir el
 *   cuestionario, el asistente vio el curso vacío y reescribió las cinco
 *   lecciones que la docente ya había corregido.
 *
 * Por eso el idioma no se elige, no se pide y no viaja: es esta constante. La
 * base conserva la columna `locale` porque es parte de la clave de cada texto,
 * pero lo único que se escribe y se lee ahí es esto.
 */
export const IDIOMA = 'es' as const;
