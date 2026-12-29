import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { get } from 'svelte/store';

import { config, loadTranslations, locale, t } from '$lib/utils/functions/translations';

/**
 * Un solo idioma, en el navegador y en el servidor. Ver `IDIOMA`.
 *
 * Los tres incidentes que costó tener varios entraron por el mismo lugar: un
 * valor por defecto en inglés. `TLocale` hace que otro idioma no compile donde
 * hay tipos; esto cubre donde no los hay —un `?? 'en'` sobre un texto que vino de
 * un pedido, el `default('en')` de un esquema— y el día en que se traiga una
 * versión nueva del proyecto original, que los tiene por todos lados.
 */

/** La raíz del repositorio. */
const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

/** Lo que se despliega y lo que eso usa. Los sitios del proyecto original no entran. */
const CARPETAS = [
  'apps/api/src',
  'apps/jobs/src',
  'apps/dashboard/src',
  'packages/utils/src',
  'packages/db/src',
  'packages/ai-assistant/src',
  'packages/email/src',
  'packages/jobs/src',
  'packages/certificates/src'
]
  .map((carpeta) => join(REPO, carpeta))
  .filter((carpeta) => existsSync(carpeta));

const OTRO_IDIOMA: Record<string, RegExp> = {
  'inglés por defecto': /(?:\?\?|\|\||\bdefault\()\s*['"]en(?:-US)?['"]/,
  'un texto guardado o pedido en inglés': /\blocale\s*(?::|=|===)\s*['"]en['"]/,
  'una conversión de tipo que lo esconde': /\bas\s+['"]en['"]/,
  'una lista de idiomas para elegir': /\bLANGUAGES\b|\blanguage-picker\b|\blanguage-selector\b/
};

/** El que pasa a español lo que quedó en otros idiomas: tiene que nombrarlos. */
const EXCEPCION = 'packages/db/src/scripts/un-solo-idioma.ts';

function archivosDe(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    if (['node_modules', 'dist', 'migrations', '__tests__', 'translations'].includes(entrada.name)) return [];

    const ruta = join(carpeta, entrada.name);

    if (entrada.isDirectory()) return archivosDe(ruta);

    return /\.(svelte|ts|js)$/.test(entrada.name) && !/\.test\./.test(entrada.name) ? [ruta] : [];
  });
}

/** Leer dos mil archivos con la máquina cargada pasa los 5 segundos de siempre. */
const PLAZO = 60_000;

describe('un solo idioma', () => {
  let lineas: Array<{ donde: string; texto: string }> = [];

  // Una sola lectura para todas las búsquedas.
  beforeAll(() => {
    const archivos = CARPETAS.flatMap(archivosDe)
      .map((ruta) => ({ ruta, nombre: relative(REPO, ruta).split(sep).join('/') }))
      .filter(({ nombre }) => nombre !== EXCEPCION);

    expect(archivos.length).toBeGreaterThan(500);

    lineas = archivos.flatMap(({ ruta, nombre }) =>
      readFileSync(ruta, 'utf8')
        .split('\n')
        .map((texto, i) => ({ donde: `${nombre}:${i + 1}`, texto }))
    );
  }, PLAZO);

  it.each(Object.entries(OTRO_IDIOMA))('en el código no vuelve %s', (_que, patron) => {
    const encontrados = lineas
      // Los comentarios cuentan cómo era antes.
      .filter(({ texto }) => patron.test(texto) && !/^\s*(\/\/|\*|\/\*)/.test(texto))
      .map(({ donde, texto }) => `${donde}: ${texto.trim().slice(0, 120)}`);

    expect(encontrados).toEqual([]);
  });

  it('la interfaz carga español y nada más', async () => {
    expect(config.loaders.map((cargador) => cargador.locale)).toEqual(['es']);

    await loadTranslations('es', '/');

    expect(get(locale)).toBe('es');
    expect(get(t)('login.login')).not.toBe('login.login');
  });
});
