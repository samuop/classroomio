import { describe, expect, it } from 'vitest';

import { configDelPuente, destinoSeguro, secretoValido } from '@cio/db/auth/rrhh-handoff';

/**
 * La entrada desde RRHH, en lo que no necesita la base: cuándo está prendida,
 * cómo se compara el secreto y adónde se puede ir después de entrar.
 *
 * El repositorio es público: lo que se prueba acá es que la puerta dependa del
 * `.env` y no de que el código no se vea.
 */

const SECRETO = 'a'.repeat(64);
const CONSULTORA = '11111111-2222-4333-8444-555555555555';
const OTRA = '66666666-7777-4888-8999-000000000000';

describe('cuándo está prendida', () => {
  it('con el secreto y las empresas, sí', () => {
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: SECRETO, RRHH_HANDOFF_ORG_IDS: `${CONSULTORA}, ${OTRA}` })).toEqual({
      secreto: SECRETO,
      raices: [CONSULTORA, OTRA]
    });
  });

  it('sin el secreto, o sin las empresas, está apagada: una configuración a medias no abre', () => {
    expect(configDelPuente({ RRHH_HANDOFF_ORG_IDS: CONSULTORA })).toBeNull();
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: SECRETO })).toBeNull();
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: SECRETO, RRHH_HANDOFF_ORG_IDS: ' , ' })).toBeNull();
    expect(configDelPuente({})).toBeNull();
  });

  it('con un secreto corto está apagada: no se puede adivinar uno largo, uno corto sí', () => {
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: 'corto', RRHH_HANDOFF_ORG_IDS: CONSULTORA })).toBeNull();
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: 'a'.repeat(31), RRHH_HANDOFF_ORG_IDS: CONSULTORA })).toBeNull();
  });

  it('con una empresa que no es un id, está apagada entera, no a medias', () => {
    expect(configDelPuente({ RRHH_HANDOFF_SECRET: SECRETO, RRHH_HANDOFF_ORG_IDS: `${CONSULTORA},consultora` })).toBeNull();
  });
});

describe('el secreto', () => {
  const config = { secreto: SECRETO, raices: [CONSULTORA] };

  it('el del .env abre', () => {
    expect(secretoValido(SECRETO, config)).toBe(true);
  });

  it('otro, uno parecido o ninguno, no', () => {
    expect(secretoValido(`${SECRETO}b`, config)).toBe(false);
    expect(secretoValido(SECRETO.slice(1), config)).toBe(false);
    expect(secretoValido('', config)).toBe(false);
    expect(secretoValido(null, config)).toBe(false);
    expect(secretoValido(undefined, config)).toBe(false);
  });
});

describe('adónde va después de entrar', () => {
  it('a una ruta del Campus', () => {
    expect(destinoSeguro('/courses/abc')).toBe('/courses/abc');
    expect(destinoSeguro('/lms?tab=mis-cursos')).toBe('/lms?tab=mis-cursos');
  });

  it('nunca a otro sitio, aunque empiece con barra', () => {
    expect(destinoSeguro('https://otro.sitio')).toBe('/');
    expect(destinoSeguro('//otro.sitio/robar')).toBe('/');
    expect(destinoSeguro('/\\otro.sitio')).toBe('/');
    expect(destinoSeguro('/\n/otro.sitio')).toBe('/');
    expect(destinoSeguro('')).toBe('/');
    expect(destinoSeguro(null)).toBe('/');
  });
});
