import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { errorEnEspanol, mensajeEnEspanol } from './mensaje-en-espanol';

/**
 * Nadie ve un error en inglés.
 *
 * La prueba de fondo lee el código de la API y pasa por el traductor CADA mensaje
 * que puede contestar: el día que se agregue uno nuevo en inglés, sale en español
 * igual, y si no saliera, se rompe acá y no delante de un alumno.
 */
const API = fileURLToPath(new URL('../../../../../../api/src', import.meta.url));

const INGLES =
  /\b(?:the|is|are|was|not|this|that|with|from|your|you|failed|found|invalid|must|cannot|has|have|been|only|an|required|already|unknown|unauthorized|forbidden|missing|user|course|email address)\b/i;

/** Lo que se le pasa a `AppError`, a `handleError` o va en `error:` / `message:`. */
const MENSAJE =
  /(?:new AppError\(\s*|handleError\(\s*c,\s*\w+,\s*|\berror:\s*|\bmessage:\s*)(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g;

function mensajesDeLaApi(): string[] {
  const textos = readdirSync(API, { recursive: true, withFileTypes: true })
    .filter(({ name }) => name.endsWith('.ts') && !name.includes('.test.'))
    .filter((entrada) => entrada.isFile())
    .flatMap((entrada) => [...readFileSync(join(entrada.parentPath, entrada.name), 'utf8').matchAll(MENSAJE)])
    // Lo que va adentro de `${…}` es un dato: un número sirve para cualquiera.
    .map(([, , texto]) => texto.replace(/\$\{[^}]*\}/g, '7').replace(/\\(['"`])/g, '$1'));

  return [...new Set(textos)].filter((texto) => /[a-zA-Z]{3}/.test(texto));
}

describe('los errores del servidor, en español', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ningún mensaje de la API llega en inglés', { timeout: 60_000 }, () => {
    const mensajes = mensajesDeLaApi();

    // Si el patrón deja de encontrar mensajes, la prueba no estaría probando nada.
    expect(mensajes.length).toBeGreaterThan(400);
    expect(mensajes.some((texto) => INGLES.test(texto))).toBe(true);

    const enIngles = mensajes
      .map((original) => ({ original, visto: mensajeEnEspanol(original) }))
      .filter(({ visto }) => INGLES.test(visto) || !visto.trim());

    expect(enIngles).toEqual([]);
  });

  it.each([
    ['Invalid email or password', null, 'El correo o la contraseña no son correctos.'],
    ['Whatever', 'INVALID_EMAIL_OR_PASSWORD', 'El correo o la contraseña no son correctos.'],
    ["Site name 'academia' already exists", null, 'La dirección «academia» ya está en uso.'],
    ['Failed to fetch', null, 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.'],
    ['Failed to update lesson', null, 'No se pudieron guardar los cambios. Probá de nuevo en unos minutos.'],
    // «Failed to fetch» solo es la red; con algo detrás es la API, que sí contestó.
    ['Failed to fetch usage stats', null, 'No se pudo cargar la información. Recargá la página.'],
    ['You must be a course team member to upload documents', null, 'No tenés permiso para hacer esto.'],
    ['Token limit reached', 'TOKEN_LIMIT_REACHED', 'Se terminó el cupo de inteligencia artificial de este mes.'],
    ['file_too_large', null, 'El archivo es demasiado pesado.'],
    [
      'Too small: expected string to have >=5 characters',
      null,
      'Falta un dato o alguno no es válido. Revisá lo que cargaste.'
    ],
    ['Unexpected error', null, 'No se pudo completar. Probá de nuevo en unos minutos.'],
    // Lo que la API ya escribió en español le gana al texto de su código.
    ['El asistente vuelve el lunes.', 'POOL_EXHAUSTED', 'El asistente vuelve el lunes.'],
    ['Failed to delete lesson', null, 'No se pudo eliminar. Probá de nuevo en unos minutos.'],
    ['Lesson not found', null, 'No lo encontramos. Puede que lo hayan eliminado: recargá la página.'],
    ['Only the owner can do this', null, 'No tenés permiso para hacer esto.'],
    ['Something totally new happened', null, 'No se pudo completar. Probá de nuevo en unos minutos.'],
    ['', null, 'No se pudo completar. Probá de nuevo en unos minutos.']
  ])('«%s» (%s)', (mensaje, codigo, visto) => {
    expect(mensajeEnEspanol(mensaje, codigo)).toBe(visto);
  });

  it('lo que ya está en español, o es una clave de `es.json`, pasa tal cual', () => {
    for (const texto of [
      'Esta lección tiene entregas: no se puede borrar.',
      'Ese aviso ya no existe',
      'snackbar.course.error.toggle_error'
    ]) {
      expect(mensajeEnEspanol(texto)).toBe(texto);
    }
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('del inglés que tapa queda el original en la consola: es donde sirve', () => {
    mensajeEnEspanol('Failed to update lesson', 'LESSON_UPDATE_FAILED');

    expect(console.warn).toHaveBeenCalledWith('Error del servidor:', 'Failed to update lesson', 'LESSON_UPDATE_FAILED');
  });

  it('en el cuerpo de un error traduce los textos y no toca lo demás', () => {
    expect(errorEnEspanol({ success: false, error: 'Lesson not found', code: 'X', field: 'title' })).toEqual({
      success: false,
      error: 'No lo encontramos. Puede que lo hayan eliminado: recargá la página.',
      code: 'X',
      field: 'title'
    });

    const zod = { success: false, error: { name: 'ZodError', issues: [{ path: ['title'] }] } };
    expect(errorEnEspanol(zod)).toEqual(zod);
    expect(errorEnEspanol(null)).toBeNull();
    expect(errorEnEspanol('Lesson not found')).toMatch(/^No lo encontramos/);
  });
});
