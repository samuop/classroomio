import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getCspDomains } from './csp-domains.js';

/**
 * Ningún medidor de terceros en el código, ni en el navegador ni en el servidor.
 *
 * El proyecto original trae varios configurados para su propio servicio. Este
 * fork no los usa y los sacó del todo: los errores y el uso quedan en nuestra
 * base (la auditoría y `@cio/analytics`).
 *
 * Esta prueba está para el día en que se traiga una versión nueva del proyecto
 * original y vuelvan con ella.
 */

/** La raíz del repositorio. */
const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

/** El `src` de cada app y cada paquete: una carpeta nueva entra sola. */
const CARPETAS = ['apps', 'packages']
  .flatMap((grupo) => readdirSync(join(REPO, grupo)).map((nombre) => join(REPO, grupo, nombre, 'src')))
  .filter((carpeta) => existsSync(carpeta));

const MEDIDORES: Record<string, RegExp> = {
  'el paquete de PostHog': /posthog-(js|node)/i,
  'un servidor de PostHog': /posthog\.com/i,
  'una clave de PostHog': /\bphc_[A-Za-z0-9]{20,}/,
  Umami: /umami/i,
  UserJot: /userjot/i,
  Tinybird: /tinybird/i,
  Sentry: /@sentry\/|sentry\.io|SENTRY_DSN/,
  Rewardful: /rewardful|wdfl\.co/i,
  Senja: /senja/i,
  'los widgets de Twitter': /platform\.twitter\.com/i,
  DiceBear: /dicebear/i,
  'la API o el servidor de licencias del proyecto original': /api\.classroomio\.(com|dev)/i,
  'el control de licencias del proyecto original': /LICENSE_KEY|LICENSE_FEATURE|requireLicense/,
  'otro medidor conocido':
    /googletagmanager\.com|google-analytics\.com|hotjar\.com|mixpanel\.com|clarity\.ms|segment\.(com|io)\b|amplitude\.com|fullstory\.com|plausible\.io|logrocket|datadoghq|newrelic/i
};

/** Los dominios del proyecto original: no son nuestros, no tienen por qué tener permiso. */
const DEL_ORIGINAL = /classroomio\.(com|dev)|clsrio\.com/i;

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
  it('no hay ninguno en el código, ni del navegador ni del servidor', () => {
    const archivos = CARPETAS.flatMap(archivosDe).map((ruta) => ({
      ruta,
      archivo: relative(REPO, ruta).split(sep).join('/')
    }));

    // Si la raíz estuviera mal calculada, la búsqueda vacía daría todo por bueno.
    for (const parte of ['apps/dashboard/', 'apps/api/', 'apps/jobs/', 'packages/db/', 'packages/utils/']) {
      expect(archivos.some(({ archivo }) => archivo.startsWith(parte))).toBe(true);
    }

    const encontrados = archivos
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
      expect(permitidos).not.toMatch(DEL_ORIGINAL);
    }
  });
});
