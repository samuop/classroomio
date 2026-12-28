import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getCspDomains } from './csp-domains.js';

/**
 * Ningún medidor de terceros en el código.
 *
 * El proyecto original trae PostHog, Umami y UserJot configurados para su propio
 * servicio, y los activa cuando `PUBLIC_IS_SELFHOSTED` no es 'true', que es lo
 * que pide el multiempresa. Este fork no los usa y los sacó del todo.
 *
 * Esta prueba está para el día en que se traiga una versión nueva del proyecto
 * original y vuelvan con ella. Las métricas propias (`@cio/analytics`) no entran
 * acá: van a nuestra API.
 */

/** La raíz del repositorio. */
const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const CARPETAS = [
  'apps/dashboard/src',
  'apps/course-app/src',
  'apps/website/src',
  'packages/ui/src',
  'packages/utils/src'
];

const MEDIDORES: Record<string, RegExp> = {
  'el paquete de PostHog': /posthog-(js|node)/i,
  'un servidor de PostHog': /posthog\.com/i,
  'una clave de PostHog': /\bphc_[A-Za-z0-9]{20,}/,
  Umami: /umami/i,
  UserJot: /userjot/i
};

const EXTENSIONES = /\.(svelte|ts|js|html|css)$/;
const ESTE_ARCHIVO = 'apps/dashboard/src/lib/utils/sin-medidores-de-terceros.test.ts';

function archivosDe(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    if (entrada.name === 'node_modules' || entrada.name === 'dist') return [];

    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) return archivosDe(ruta);

    return EXTENSIONES.test(entrada.name) ? [ruta] : [];
  });
}

function medidoresEn(texto: string): string[] {
  return Object.entries(MEDIDORES)
    .filter(([, patron]) => patron.test(texto))
    .map(([nombre]) => nombre);
}

describe('medidores de terceros', () => {
  it('no hay ninguno en el código que llega al navegador', () => {
    const archivos = CARPETAS.map((carpeta) => join(REPO, carpeta))
      .filter((carpeta) => existsSync(carpeta))
      .flatMap(archivosDe);

    // Si la raíz estuviera mal calculada, la búsqueda vacía daría todo por bueno.
    expect(archivos.length).toBeGreaterThan(500);

    const encontrados = archivos
      .map((ruta) => ({ archivo: relative(REPO, ruta).split(sep).join('/'), ruta }))
      .filter(({ archivo }) => archivo !== ESTE_ARCHIVO)
      .flatMap(({ archivo, ruta }) => medidoresEn(readFileSync(ruta, 'utf8')).map((m) => `${archivo}: ${m}`));

    expect(encontrados).toEqual([]);
    // Lee miles de archivos: con el disco frío, los 5 s de siempre no alcanzan.
  }, 30_000);

  it('no hay ninguno entre las dependencias', () => {
    const conMedidores = ['apps', 'packages']
      .flatMap((grupo) => readdirSync(join(REPO, grupo)).map((nombre) => `${grupo}/${nombre}/package.json`))
      .filter((archivo) => existsSync(join(REPO, archivo)))
      .filter((archivo) => medidoresEn(readFileSync(join(REPO, archivo), 'utf8')).length > 0);

    expect(conMedidores).toEqual([]);
  });

  it('la política del navegador tampoco los deja salir, en ninguno de los dos modos', () => {
    for (const autoalojado of [true, false]) {
      const permitidos = JSON.stringify(getCspDomains(autoalojado, 'https://api.example.com', 'files.example.com'));

      expect(medidoresEn(permitidos)).toEqual([]);
    }
  });
});
