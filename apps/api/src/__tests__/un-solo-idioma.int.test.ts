/**
 * Las lecciones guardadas en otro idioma pasan a español, contra un Postgres de
 * verdad.
 *
 * Corre en cada despliegue y sobre el trabajo de la gente, así que lo que
 * importa probar es lo que NO toca. Y es SQL: un mock no diría nada.
 *
 * Se arma en un esquema propio, con las dos tablas copiadas de las de verdad: la
 * función recorre TODA la tabla, y la base de desarrollo es compartida.
 */
import { randomUUID } from 'node:crypto';

import 'dotenv/config';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { unSoloIdioma } from '@cio/db/scripts/un-solo-idioma';

const ESQUEMA = `prueba_idioma_${randomUUID().slice(0, 8)}`;
const CONEXION = process.env.DATABASE_URL ?? '';

const admin = postgres(CONEXION, { max: 1, onnotice: () => {} });
/** Las tablas sin nombre de esquema se resuelven primero en el de la prueba. */
const sql = postgres(CONEXION, { max: 1, onnotice: () => {}, connection: { search_path: `${ESQUEMA}, public` } });

beforeAll(async () => {
  await admin.unsafe(`CREATE SCHEMA ${ESQUEMA}`);
  await admin.unsafe(`CREATE TABLE ${ESQUEMA}.lesson_language (LIKE public.lesson_language INCLUDING ALL)`);
  await admin.unsafe(`CREATE TABLE ${ESQUEMA}.lesson_embedding (LIKE public.lesson_embedding INCLUDING DEFAULTS)`);
});

afterAll(async () => {
  await admin.unsafe(`DROP SCHEMA IF EXISTS ${ESQUEMA} CASCADE`);
  await Promise.all([admin.end(), sql.end()]);
});

beforeEach(async () => {
  await sql`DELETE FROM lesson_language`;
  await sql`DELETE FROM lesson_embedding`;
});

let id = 0;

async function guardar(lessonId: string, locale: string, content: string | null) {
  id += 1;
  await sql`INSERT INTO lesson_language (id, lesson_id, locale, content) VALUES (${id}, ${lessonId}, ${locale}, ${content})`;
}

async function indexar(lessonId: string, locale: string, content: string) {
  id += 1;
  await sql`
    INSERT INTO lesson_embedding (id, lesson_id, course_id, locale, chunk_index, content, embedding)
    VALUES (${id}, ${lessonId}, ${randomUUID()}, ${locale}, 0, ${content},
            (SELECT array_agg(0.1)::vector FROM generate_series(1, 3072))::halfvec)
  `;
}

const textosDe = async (lessonId: string) =>
  Object.fromEntries(
    (await sql`SELECT locale, content FROM lesson_language WHERE lesson_id = ${lessonId} ORDER BY id`).map((fila) => [
      fila.locale,
      fila.content
    ])
  );

describe('unSoloIdioma', () => {
  it('una lección que sólo está en otro idioma pasa a español, con el texto intacto', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'en', '<p>Los cinco perfiles de cliente.</p>');

    expect(await unSoloIdioma(sql)).toBe(1);
    expect(await textosDe(leccion)).toEqual({ es: '<p>Los cinco perfiles de cliente.</p>' });
  });

  it('una que ya tiene texto en español no se toca, y el otro no se borra', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'es', '<p>La que se lee.</p>');
    await guardar(leccion, 'en', '<p>La otra.</p>');

    expect(await unSoloIdioma(sql)).toBe(0);
    expect(await textosDe(leccion)).toEqual({ es: '<p>La que se lee.</p>', en: '<p>La otra.</p>' });
  });

  it('con la de español creada pero vacía, el texto va ahí: nunca quedan dos en español', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'es', '<p></p>');
    await guardar(leccion, 'en', '<p>Escrita.</p>');

    expect(await unSoloIdioma(sql)).toBe(1);

    const enEspanol = await sql`SELECT content FROM lesson_language WHERE lesson_id = ${leccion} AND locale = 'es'`;
    expect(enEspanol.map((fila) => fila.content)).toEqual(['<p>Escrita.</p>']);
  });

  it('entre varias, elige la de inglés: era el valor por defecto', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'en', '<p>Por defecto.</p>');
    await guardar(leccion, 'fr', '<p>Otra.</p>');

    await unSoloIdioma(sql);

    expect((await textosDe(leccion)).es).toBe('<p>Por defecto.</p>');
  });

  it('una lección que es sólo una imagen también cuenta como escrita', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'en', '<img src="https://medios.ejemplo.test/a.jpg">');

    expect(await unSoloIdioma(sql)).toBe(1);
  });

  it('una vacía en todos los idiomas queda como está', async () => {
    const leccion = randomUUID();
    await guardar(leccion, 'en', '<p>&nbsp;</p>');

    expect(await unSoloIdioma(sql)).toBe(0);
    expect(await textosDe(leccion)).toEqual({ en: '<p>&nbsp;</p>' });
  });

  it('el índice de búsqueda pasa con ella, y no pisa el que ya había en español', async () => {
    const [sola, conIndice] = [randomUUID(), randomUUID()];
    await guardar(sola, 'en', '<p>Texto.</p>');
    await indexar(sola, 'en', 'Texto.');
    await guardar(conIndice, 'es', '<p>Texto.</p>');
    await indexar(conIndice, 'es', 'Texto.');
    await indexar(conIndice, 'en', 'Otro.');

    await unSoloIdioma(sql);

    const indices = async (leccion: string) =>
      (await sql`SELECT locale FROM lesson_embedding WHERE lesson_id = ${leccion} ORDER BY locale`).map(
        (f) => f.locale
      );

    expect(await indices(sola)).toEqual(['es']);
    expect((await indices(conIndice)).sort()).toEqual(['en', 'es']);
  });

  it('la segunda vez no encuentra nada que hacer', async () => {
    await guardar(randomUUID(), 'en', '<p>Una.</p>');

    expect(await unSoloIdioma(sql)).toBe(1);
    expect(await unSoloIdioma(sql)).toBe(0);
  });
});
