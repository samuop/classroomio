import { anotarCambio, anotarEscritura, lineasDelRegistro, registroVacio } from '@api/services/agent/round-ledger';
import { reescriturasSinDecir } from '@api/services/agent/reescrituras-sin-decir';

/**
 * Una lección reescrita entera, y un mensaje que no lo cuenta.
 *
 * El caso medido (producción, 2026-12-18): una docente pidió diez preguntas, el
 * asistente reescribió las cinco lecciones que ella ya había corregido, y
 * contestó sólo que había agregado las preguntas.
 */
const TITULOS = [
  'Introducción',
  'Tipos de clientes',
  'Gestión emocional',
  'Lo objetivo y lo subjetivo',
  'El paso a paso'
];

function rondaQueReescribe(titulos: readonly string[] = TITULOS) {
  const registro = registroVacio();

  titulos.forEach((title, i) => anotarEscritura(registro, { id: `leccion-${i}`, title }, true));

  return registro;
}

const calladas = (texto: string, registro = rondaQueReescribe()) =>
  reescriturasSinDecir({ texto, cambios: registro.cambios }).map((leccion) => leccion.title);

describe('lo que la ronda reescribió y el mensaje calló', () => {
  it('el caso de producción: contó las preguntas y ninguna lección', () => {
    const texto =
      'Agregué las 10 preguntas al cuestionario @[Evaluación](exercise:e1), distribuyendo exactamente 2 preguntas ' +
      'prácticas por cada uno de los 5 módulos del curso con variedad de formatos.\n\n' +
      '¿Querés que hagamos el chequeo de publicación para ver si el curso ya está listo?';

    expect(calladas(texto)).toEqual(TITULOS);
  });

  it('trae el id de cada una, para poder ir a verla', () => {
    const [primera] = reescriturasSinDecir({ texto: 'Listo.', cambios: rondaQueReescribe(['Introducción']).cambios });

    expect(primera).toEqual({ id: 'leccion-0', title: 'Introducción' });
  });

  it('una ronda que se cortó sin decir nada también avisa', () => {
    expect(calladas('')).toEqual(TITULOS);
  });

  it('escribir una lección que estaba vacía no es reescribirla', () => {
    const registro = registroVacio();
    anotarEscritura(registro, { id: 'l1', title: 'Introducción' }, false);

    expect(calladas('Agregué las preguntas.', registro)).toEqual([]);
  });

  it('editar un bloque tampoco', () => {
    const registro = registroVacio();
    anotarCambio(registro, 'edito', 'Introducción', { entidad: { tipo: 'Lesson', id: 'l1' } });

    expect(calladas('Agregué las preguntas.', registro)).toEqual([]);
  });
});

describe('lo que cuenta como haberlo dicho', () => {
  const una = () => rondaQueReescribe(['Tipos de clientes']);

  it.each([
    'Reescribí @[Tipos de clientes](lesson:l0) con el foco en el mostrador.',
    'Reescribí la lección @[Tipos de clientes](lesson:l0) completamente en español.',
    'Adapté los ejemplos, casos y pautas de @[Tipos de clientes](lesson:l0) al rubro.',
    'Redacté la lección Tipos de clientes con cinco perfiles.',
    'La lección @[Tipos de clientes](lesson:l0) quedó actualizada con tus correcciones.',
    'Guardé la regla para todo el curso y reescribí el contenido en español en @[Tipos de clientes](lesson:l0).',
    'Listo: se reescribió @[Tipos de clientes](lesson:l0) desde cero.'
  ])('«%s»', (texto) => {
    expect(calladas(texto, una())).toEqual([]);
  });

  it('una lista debajo de la frase que lo anuncia, con viñetas o con números', () => {
    const conVinetas = `Reescribí estas lecciones:\n\n${TITULOS.map((t, i) => `- @[${t}](lesson:l${i})`).join('\n')}`;
    const conNumeros = `Actualicé el contenido de:\n${TITULOS.map((t, i) => `${i + 1}. **@[${t}](lesson:l${i})**: más breve.`).join('\n')}`;

    expect(calladas(conVinetas)).toEqual([]);
    expect(calladas(conNumeros)).toEqual([]);
  });

  it('decir que fueron las lecciones, sin nombrarlas una por una', () => {
    expect(calladas('Reescribí las cinco lecciones en español y agregué las 10 preguntas.')).toEqual([]);
    expect(calladas('Volví a redactar todas las lecciones del curso.')).toEqual([]);
    expect(calladas('Se actualizaron las lecciones con el nuevo protocolo.')).toEqual([]);
  });
});

describe('lo que NO alcanza', () => {
  const una = () => rondaQueReescribe(['Tipos de clientes']);

  it.each([
    'Agregué dos preguntas sobre @[Tipos de clientes](lesson:l0).',
    'Actualicé las preguntas de @[Tipos de clientes](lesson:l0).',
    'Actualicé el cuestionario para que siga lo que dice @[Tipos de clientes](lesson:l0).',
    'No reescribí @[Tipos de clientes](lesson:l0).',
    '¿Querés que revisemos @[Tipos de clientes](lesson:l0)?',
    'El cuestionario cubre @[Tipos de clientes](lesson:l0) y el resto del curso.',
    'Reescribí @[Introducción](lesson:l9) y agregué preguntas sobre @[Tipos de clientes](lesson:l0).',
    'Redacté las 10 preguntas de las 5 lecciones.'
  ])('«%s»', (texto) => {
    expect(calladas(texto, una())).toEqual(['Tipos de clientes']);
  });

  it('nombrar algunas deja afuera a las otras', () => {
    expect(calladas('Reescribí @[Introducción](lesson:l0) y @[El paso a paso](lesson:l4).')).toEqual([
      'Tipos de clientes',
      'Gestión emocional',
      'Lo objetivo y lo subjetivo'
    ]);
  });
});

describe('el registro distingue escribir de reescribir', () => {
  it('lo dice con su palabra', () => {
    expect(lineasDelRegistro(rondaQueReescribe(['Introducción']))).toEqual(['Reescribió «Introducción»']);
  });

  it('la segunda pasada del escritor sobre una lección nueva no la vuelve una reescritura', () => {
    const registro = registroVacio();

    anotarEscritura(registro, { id: 'l1', title: 'Introducción' }, false);
    // En el rebote, lo que hay guardado es la primera pasada de esta misma ronda.
    anotarEscritura(registro, { id: 'l1', title: 'Introducción' }, true);

    expect(lineasDelRegistro(registro)).toEqual(['Escribió «Introducción» (2 veces)']);
  });

  it('ni al revés: la segunda pasada de una reescritura sigue siéndolo', () => {
    const registro = registroVacio();

    anotarEscritura(registro, { id: 'l1', title: 'Introducción' }, true);
    anotarEscritura(registro, { id: 'l1', title: 'Introducción' }, true);

    expect(lineasDelRegistro(registro)).toEqual(['Reescribió «Introducción» (2 veces)']);
  });

  it('dos lecciones con el mismo título no se confunden', () => {
    const registro = registroVacio();

    anotarEscritura(registro, { id: 'l1', title: 'Repaso' }, false);
    anotarEscritura(registro, { id: 'l2', title: 'Repaso' }, true);

    expect(registro.cambios.map((c) => [c.accion, c.entidad?.id])).toEqual([
      ['escribio', 'l1'],
      ['reescribio', 'l2']
    ]);
  });
});
