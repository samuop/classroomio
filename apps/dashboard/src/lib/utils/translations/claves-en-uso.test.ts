import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import es from './es.json';

/**
 * Todo texto que una pantalla pide tiene que estar en `es.json`.
 *
 * Hay un solo idioma y no hay otro de respaldo: una clave que falta no se ve en
 * inglés, se ve como `course.navItem.algo`. Antes esto comparaba el español
 * contra el inglés, que era quien tapaba los huecos; ahora se compara contra lo
 * que el código usa de verdad.
 *
 * Sólo ve las claves escritas enteras (`$t('a.b')`). Las que se arman en el
 * momento (`$t(\`a.${b}\`)`) no se pueden comprobar leyendo el código.
 */

type Arbol = { [clave: string]: unknown };

const SRC = fileURLToPath(new URL('../../../', import.meta.url));

/** Las hojas del árbol: `{ a: { b: 'x' } }` → `[['a.b', 'x']]`. */
function hojas(arbol: Arbol, prefijo = ''): Array<[string, unknown]> {
  return Object.entries(arbol).flatMap(([clave, valor]) =>
    valor !== null && typeof valor === 'object' && !Array.isArray(valor)
      ? hojas(valor as Arbol, `${prefijo}${clave}.`)
      : ([[`${prefijo}${clave}`, valor]] as Array<[string, unknown]>)
  );
}

function archivosDe(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name);

    if (entrada.isDirectory()) return archivosDe(ruta);

    return /\.(svelte|ts|js)$/.test(entrada.name) && !/\.test\.|\.d\.ts$/.test(entrada.name) ? [ruta] : [];
  });
}

/** `$t('a.b')`, `t.get('a.b')`, `get(t)('a.b')` y `snackbar.error('a.b')`, que lo traduce al mostrarlo. */
const PEDIDO = /(?:\$t|\bt\.get|\bget\(t\)|\bsnackbar\.(?:success|error|info))\(\s*(['"`])((?:[\w-]+\.)+[\w-]+)\1/g;

/** Un aviso o el título de una pestaña con el texto puesto ahí mismo. */
const TEXTO_A_MANO =
  /\bsnackbar\.(?:success|error|info)\(\s*(['"])(?!(?:[\w-]+\.)+[\w-]+\1)[^'"]+\1\s*[,)+]|<title>\s*[^{<\s][^<]*/g;

/** Leer mil archivos con la máquina cargada pasa los 5 segundos de siempre. */
const PLAZO = 60_000;

type Archivo = { ruta: string; texto: string };

function clavesEnUso(archivos: Archivo[]): Map<string, string> {
  const usadas = new Map<string, string>();

  for (const { ruta: archivo, texto } of archivos) {
    for (const pedido of texto.matchAll(PEDIDO)) {
      usadas.set(pedido[2], relative(SRC, archivo));
    }
  }

  return usadas;
}

describe('los textos en español', () => {
  const enEspanol = new Map(hojas(es as Arbol));
  let archivos: Archivo[] = [];

  beforeAll(() => {
    archivos = archivosDe(SRC).map((ruta) => ({ ruta, texto: readFileSync(ruta, 'utf8') }));
  }, PLAZO);

  it('están todos los que el código pide', () => {
    const usadas = clavesEnUso(archivos);
    const faltantes = [...usadas]
      .filter(([clave]) => !enEspanol.has(clave))
      .map(([clave, donde]) => `${clave} ← ${donde}`);

    // Que la búsqueda encuentre algo: con cero claves en uso, lo de abajo pasaría siempre.
    expect(usadas.size).toBeGreaterThan(2000);
    expect(faltantes).toEqual([]);
  });

  it('no hay avisos ni títulos de pestaña escritos a mano', () => {
    // Los del proyecto original estaban en inglés y no los veía ninguna prueba:
    // el alumno entregaba y leía «Exercise submitted successfully».
    const aMano = archivos
      // El certificado se imprime en una ventana propia, con el nombre del curso.
      .filter(({ ruta }) => !ruta.endsWith('export-panel.svelte'))
      .flatMap(({ ruta, texto }) => [...texto.matchAll(TEXTO_A_MANO)].map((m) => `${m[0]} ← ${relative(SRC, ruta)}`));

    expect(aMano).toEqual([]);
  });

  it('ninguno quedó vacío', () => {
    // En pantalla es un hueco: un botón sin texto, un título que no está.
    const vacios = [...enEspanol]
      .filter(([, valor]) => typeof valor === 'string' && valor.trim() === '')
      .map(([clave]) => clave);

    expect(vacios).toEqual([]);
  });
});
