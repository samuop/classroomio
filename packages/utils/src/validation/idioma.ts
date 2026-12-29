import * as z from 'zod';

import { IDIOMA } from '../constants/idioma';

/**
 * El idioma que trae un pedido: llegue lo que llegue —o nada—, es español.
 *
 * Se corrige en vez de rechazarse porque lo manda gente que no puede elegirlo:
 * una pestaña abierta desde antes de que hubiera un solo idioma todavía guarda
 * la lección con `locale: 'en'`, y devolverle un error es hacerle perder a la
 * docente lo que acaba de escribir.
 */
export const ZIdioma = z.enum([IDIOMA]).catch(IDIOMA);
