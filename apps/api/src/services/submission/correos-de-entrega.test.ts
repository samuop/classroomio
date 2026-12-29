import { describe, expect, it } from 'vitest';

import { correoDeCambioDeEstado, correoDeEntregaNueva } from './correos-de-entrega';

const ENTREGA = {
  alumno: 'Ana',
  ejercicio: 'Evaluación',
  curso: 'Ventas',
  leccion: 'El mostrador',
  estado: 3,
  nota: 8,
  maximo: 10,
  enlace: 'https://campus.test/ejercicio'
};

/** Salían en inglés: «Your score was…», «A student just submitted…». */
const INGLES = /\b(?:the|your|you|score|student|submitted|hello|click|has|been|updated|view)\b/i;

describe('los correos de una entrega', () => {
  it('la nota sólo va cuando está calificada', () => {
    const calificada = correoDeCambioDeEstado(ENTREGA);
    const enProgreso = correoDeCambioDeEstado({ ...ENTREGA, estado: 2 });

    expect(calificada.subject).toBe('Ya está tu nota de Evaluación');
    expect(calificada.content).toContain('Tu nota: 8 de 10.');
    expect(calificada.content).toContain('El mostrador');
    expect(enProgreso.subject).toBe('Novedades de tu entrega de Evaluación');
    expect(enProgreso.content).toContain('En progreso');
    expect(enProgreso.content).not.toContain('nota');
  });

  it('sin nombre y sin lección se lee igual de bien', () => {
    const { content } = correoDeCambioDeEstado({ ...ENTREGA, alumno: ' ', leccion: null });

    expect(content).toContain('<p>Hola:</p>');
    expect(content).toContain('Es del curso <strong>Ventas</strong>.');
    expect(content).not.toMatch(/undefined|null/);
  });

  it('ninguno tiene inglés, y lo que escribe la gente no entra como HTML', () => {
    const correos = [
      correoDeCambioDeEstado({ ...ENTREGA, alumno: '<img src=x>' }),
      correoDeEntregaNueva({
        alumno: '<script>1</script>',
        ejercicio: 'Evaluación',
        enlaceAlEjercicio: 'https://campus.test/a',
        enlaceALasEntregas: 'https://campus.test/b'
      })
    ];

    for (const { subject, content } of correos) {
      expect(`${subject} ${content.replace(/<[^>]+>/g, ' ')}`).not.toMatch(INGLES);
      expect(content).not.toMatch(/<img|<script/);
    }
    expect(correos[1].subject).toBe('Entrega nueva: Evaluación');
  });
});
