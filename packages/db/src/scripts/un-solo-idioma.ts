import type { Sql } from 'postgres';

import { IDIOMA } from '@cio/utils/constants';

/**
 * Deja el texto de cada lección en el único idioma que la aplicación lee.
 *
 * De cuando había diez idiomas quedaron lecciones escritas sólo en otro: en
 * español, pero guardadas como inglés (ver `IDIOMA`). Con un solo idioma se
 * verían vacías, así que ese texto pasa a ser EL de la lección, y con él su
 * índice de búsqueda.
 *
 * No toca una lección que ya tiene texto en español, y no borra nada: donde hay
 * dos textos, cuál es el bueno lo sabe quien la escribió. El otro queda en la
 * base sin que nadie lo lea.
 *
 * Corre en cada `db:setup`, o sea en cada despliegue. La segunda vez no
 * encuentra nada que hacer.
 *
 * @returns cuántas lecciones pasaron a español.
 */
export async function unSoloIdioma(sql: Sql): Promise<number> {
  return sql.begin(async (tx) => {
    // La que se queda, para cada lección sin nada en español: la de inglés si la
    // hay —era el valor por defecto—, y si no la última que se guardó.
    const elegidas = await tx<{ id: number; lessonId: string; locale: string | null }[]>`
      WITH escritas AS (
        SELECT id, lesson_id, locale
        FROM lesson_language
        WHERE content ~* '<(img|svg|iframe|video|audio)'
           OR length(trim(replace(regexp_replace(coalesce(content, ''), '<[^>]*>', '', 'g'), '&nbsp;', ' '))) > 0
      )
      SELECT DISTINCT ON (otra.lesson_id) otra.id, otra.lesson_id AS "lessonId", otra.locale
      FROM escritas otra
      WHERE otra.locale IS DISTINCT FROM ${IDIOMA}
        AND otra.lesson_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM escritas propia WHERE propia.lesson_id = otra.lesson_id AND propia.locale = ${IDIOMA}
        )
      ORDER BY otra.lesson_id, (otra.locale = 'en') DESC NULLS LAST, otra.id DESC
    `;

    for (const { id, lessonId, locale } of elegidas) {
      // Con una fila en español vacía ya creada, el texto va ahí: una segunda
      // fila en español sería otra vez dos versiones de la misma lección.
      const enLaVacia = await tx`
        UPDATE lesson_language
        SET content = (SELECT content FROM lesson_language WHERE id = ${id})
        WHERE lesson_id = ${lessonId} AND locale = ${IDIOMA}
      `;

      if (enLaVacia.count === 0) {
        await tx`UPDATE lesson_language SET locale = ${IDIOMA} WHERE id = ${id}`;
      }

      await tx`
        UPDATE lesson_embedding
        SET locale = ${IDIOMA}
        WHERE lesson_id = ${lessonId}
          AND locale = ${locale ?? 'en'}
          AND NOT EXISTS (
            SELECT 1 FROM lesson_embedding propio WHERE propio.lesson_id = ${lessonId} AND propio.locale = ${IDIOMA}
          )
      `;
    }

    return elegidas.length;
  });
}
