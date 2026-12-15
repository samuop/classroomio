/**
 * The login page explains why the sign-in from the HR platform ended there. Each reason the HR platform sends has its
 * message, in English and in Spanish, and nothing else from the URL becomes text on the page.
 */
import { describe, expect, it } from 'vitest';
import en from '$lib/utils/translations/en.json';
import es from '$lib/utils/translations/es.json';
import { rrhhEntryNotice } from './rrhh-entry';

const RAZONES = ['vencida', 'sin-cuenta', 'no-habilitada', 'correo-sin-confirmar', 'no-disponible'];

const leer = (arbol: unknown, clave: string) =>
  clave.split('.').reduce<unknown>((nodo, parte) => (nodo as Record<string, unknown> | undefined)?.[parte], arbol);

describe('el aviso del ingreso cuando la entrada desde RRHH no entró directo', () => {
  it('cada motivo que manda RRHH tiene su aviso, en inglés y en español', () => {
    for (const razon of RAZONES) {
      const clave = rrhhEntryNotice(razon);
      expect(clave, razon).not.toBeNull();
      expect(typeof leer(en, clave!), `${clave} en inglés`).toBe('string');
      expect(typeof leer(es, clave!), `${clave} en español`).toBe('string');
    }
  });

  it('cualquier otra cosa no muestra nada: el texto de la dirección nunca llega a la pantalla', () => {
    for (const otra of [null, '', 'cualquier-cosa', '<script>alert(1)</script>', 'toString', '__proto__', 'constructor']) {
      expect(rrhhEntryNotice(otra), String(otra)).toBeNull();
    }
  });
});
