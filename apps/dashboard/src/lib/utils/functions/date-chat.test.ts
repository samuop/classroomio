import { describe, expect, it } from 'vitest';

import { formatChatMessageTime } from './date';

/**
 * La hora de cada mensaje del chat.
 *
 * La máquina de estos tests está en UTC, como el servidor y como el CI: si la
 * hora se calculara en la zona del sistema y no en la argentina, un mensaje de
 * las 23:30 de anoche diría «02:30» como si fuera de hoy, y acá se vería.
 */
process.env.TZ = 'UTC';

const ayer = (hora: string) => `ayer ${hora}`;
// 15 de diciembre de 2026, 9:00 en Argentina.
const ahora = new Date('2026-12-15T12:00:00Z');

describe('la hora de un mensaje del chat', () => {
  it('la máquina de la prueba está en UTC', () => {
    expect(new Date(2026, 11, 15).getTimezoneOffset()).toBe(0);
  });

  it('de hoy, sólo la hora, en hora argentina', () => {
    expect(formatChatMessageTime('2026-12-15T11:49:00Z', ayer, ahora)).toBe('08:49');
  });

  it('de anoche tarde es «ayer», aunque en UTC ya sea hoy', () => {
    expect(formatChatMessageTime('2026-12-15T02:30:00Z', ayer, ahora)).toBe('ayer 23:30');
  });

  it('de antes, con el día; de otro año, con el año', () => {
    expect(formatChatMessageTime('2026-12-10T18:49:00Z', ayer, ahora)).toBe('10 dic 15:49');
    expect(formatChatMessageTime('2025-12-10T18:49:00Z', ayer, ahora)).toBe('10 dic 2025 15:49');
  });

  it('sin fecha, o con una que no es fecha, nada', () => {
    expect(formatChatMessageTime(undefined, ayer, ahora)).toBe('');
    expect(formatChatMessageTime('no es una fecha', ayer, ahora)).toBe('');
  });
});
