import { QUESTION_TYPE_IDS } from '@cio/question-types';
import { describe, expect, it, vi } from 'vitest';

/**
 * La correcta no puede estar siempre en el mismo lugar.
 *
 * El 2026-12-29, en producción, la opción correcta era la primera en 15 de 20
 * preguntas de un curso con cincuenta alumnos: el asistente la escribe primero y
 * nada mezclaba las opciones. Ver `orden-de-opciones.ts`.
 */

const falso = vi.hoisted(() => ({ esDelEquipo: vi.fn(), getExercise: vi.fn(), respuestas: vi.fn() }));

vi.mock('@cio/db/queries/group', () => ({ isCourseTeamMemberOrOrgAdmin: falso.esDelEquipo }));
vi.mock('@cio/db/queries/agent', () => ({
  getLessonCourseBinding: vi.fn(),
  getExerciseCourseBinding: vi.fn(),
  getCourseSectionBinding: vi.fn()
}));
vi.mock('@cio/db/queries/submission', () => ({ getAnswersOfProfileForExercise: falso.respuestas }));
vi.mock('@api/services/lesson/lesson', () => ({ getLesson: vi.fn() }));
vi.mock('@api/services/exercise/exercise', () => ({ getExercise: falso.getExercise }));

// Para la herramienta del tutor.
vi.mock('@cio/db', () => ({ db: {} }));
vi.mock('@api/services/agent/chat-context', () => ({
  verifyLessonBelongsToCourse: vi.fn(async () => {}),
  verifyExerciseBelongsToCourse: vi.fn(async () => {})
}));
vi.mock('@api/services/agent/embeddings', () => ({ semanticSearchCourse: vi.fn() }));
vi.mock('@api/services/course/section', () => ({ listCourseSections: vi.fn(async () => []) }));

const { buildStudentAgentTools } = await import('@api/services/agent/student-tools');
const { exerciseForViewer } = await import('@api/services/course/locked-content');
const { alGuardar, paraElAlumno, paraImprimir } = await import('@api/services/exercise/orden-de-opciones');

const alumnos = (n: number) => Array.from({ length: n }, (_, i) => `alumno-${i}`);

/** Una pregunta con la correcta primera, como las que había. */
function pregunta(id: number, questionTypeId: number, labels: string[], correctas = 1) {
  return {
    id,
    questionTypeId,
    settings: {} as Record<string, unknown>,
    options: labels.map((label, i) => ({ id: id * 10 + i, label, isCorrect: i < correctas }))
  };
}

const CUATRO = ['La correcta', 'Otra', 'Otra más', 'La última'];
const deUna = (id = 1) => pregunta(id, QUESTION_TYPE_IDS.RADIO, CUATRO);
const ejercicio = <T>(questions: T[], estado = {}) => ({ isComplete: false, questions, ...estado });
const lugarDe = (q: { options: Array<{ isCorrect: boolean }> }) => q.options.findIndex((o) => o.isCorrect);

/** Cuántas veces cayó la correcta en cada lugar. */
function reparto(lugares: number[], cuantos: number): number[] {
  return Array.from({ length: cuantos }, (_, i) => lugares.filter((lugar) => lugar === i).length);
}

describe('lo que ve cada alumno', () => {
  it('la correcta cae en los cuatro lugares por igual', () => {
    const lugares = alumnos(2000).map((a) => lugarDe(paraElAlumno(ejercicio([deUna()]), a).questions[0]));

    // 500 cada uno; una mezcla mal hecha favorece a alguno por cientos.
    for (const veces of reparto(lugares, 4)) expect(Math.abs(veces - 500)).toBeLessThan(90);
  });

  it('en un mismo examen cambia de una pregunta a otra', () => {
    const examen = ejercicio(Array.from({ length: 400 }, (_, i) => deUna(i + 1)));
    const lugares = paraElAlumno(examen, 'alumno-1').questions.map(lugarDe);

    for (const veces of reparto(lugares, 4)) expect(Math.abs(veces - 100)).toBeLessThan(40);
  });

  it('las de varias correctas tampoco las dejan todas arriba', () => {
    const q = pregunta(7, QUESTION_TYPE_IDS.CHECKBOX, ['a1', 'a2', 'b1', 'b2', 'b3'], 2);
    const todasArriba = alumnos(1000).filter((a) => {
      const [x, y] = paraElAlumno(ejercicio([q]), a).questions[0].options;
      return x.isCorrect && y.isCorrect;
    });

    // Por azar, 1 de cada 10.
    expect(todasArriba.length).toBeLessThan(170);
  });

  it('un alumno ve siempre el mismo orden: al recargar y al revisar lo que entregó', () => {
    const antes = paraElAlumno(ejercicio([deUna()]), 'alumno-1').questions[0].options;

    expect(paraElAlumno(ejercicio([deUna()]), 'alumno-1').questions[0].options).toEqual(antes);
    expect(paraElAlumno(ejercicio([deUna()], { isComplete: true }), 'alumno-1').questions[0].options).toEqual(antes);
  });

  it('no pierde ni cambia ninguna opción, tampoco dentro de las secciones, ni toca el original', () => {
    const original = { ...ejercicio([deUna()]), sections: [{ questions: [deUna(2)] }] };
    const copia = structuredClone(original);
    const visto = paraElAlumno(original, 'alumno-3');
    const porId = (os: Array<{ id: number }>) => [...os].sort((a, b) => a.id - b.id);

    expect(porId(visto.questions[0].options)).toEqual(copia.questions[0].options);
    expect(porId(visto.sections[0].questions[0].options)).toEqual(copia.sections[0].questions[0].options);
    expect(original).toEqual(copia);
  });

  it('por la puerta de la API: el alumno las recibe mezcladas y el equipo, como están guardadas', async () => {
    const guardado = () => ({ ...ejercicio([deUna()]), id: 'e', courseId: 'c', isUnlocked: true });
    falso.getExercise.mockImplementation(async () => guardado());

    falso.esDelEquipo.mockResolvedValue(true);
    expect((await exerciseForViewer('c', 'e', 'docente')).questions[0].options).toEqual(deUna().options);

    falso.esDelEquipo.mockResolvedValue(false);
    const primeras = await Promise.all(
      alumnos(60).map(async (a) => (await exerciseForViewer('c', 'e', a)).questions[0].options[0].label)
    );
    expect(new Set(primeras).size).toBe(4);
  });

  it('el tutor las lee en el mismo orden que las ve ese alumno', async () => {
    falso.getExercise.mockImplementation(async () => ({
      ...ejercicio([deUna()]),
      id: 'e',
      courseId: 'c',
      isUnlocked: true
    }));
    falso.esDelEquipo.mockResolvedValue(false);

    for (const a of alumnos(12)) {
      const tutor = buildStudentAgentTools('org', a, 'c', {} as never) as unknown as Record<
        string,
        {
          execute: (
            args: object,
            opciones: object
          ) => Promise<{ questions: Array<{ options: Array<{ label: string }> }> }>;
        }
      >;
      const leido = await tutor.read_exercise.execute({ exerciseId: 'e' }, { toolCallId: 't', messages: [] });
      const visto = await exerciseForViewer('c', 'e', a);

      expect(leido.questions[0].options.map((o) => o.label)).toEqual(visto.questions[0].options.map((o) => o.label));
    }
  });
});

describe('lo que no se puede mover', () => {
  it.each([
    'Todas las anteriores',
    'Ninguna de las anteriores.',
    'Todas las opciones son correctas',
    'Ambas son falsas'
  ])('«%s» queda al final', (ultima) => {
    const q = pregunta(3, QUESTION_TYPE_IDS.RADIO, ['Uno', 'Dos', 'Tres', ultima]);

    for (const a of alumnos(80)) {
      expect(paraElAlumno(ejercicio([q]), a).questions[0].options.at(-1)?.label).toBe(ultima);
    }
  });

  it.each(['A y B', 'Sólo a) y c)', 'A, B y C son correctas', 'Las opciones b y d son falsas'])(
    'con «%s», que las nombra por su letra, ninguna se mueve',
    (label) => {
      const q = pregunta(4, QUESTION_TYPE_IDS.RADIO, ['Uno', 'Dos', 'Tres', label]);

      for (const a of alumnos(40)) expect(paraElAlumno(ejercicio([q]), a).questions[0].options).toEqual(q.options);
    }
  );

  // Las tres están en cursos reales y no se refieren a las otras opciones.
  it.each([
    'Se adelanta y se programa para el martes anterior.',
    'Desconectar todas las heladeras y apagar las luces de emergencia.',
    'Ambas retenciones se aplican sobre el importe bruto.'
  ])('«%s» es una opción como cualquiera', (label) => {
    const q = pregunta(5, QUESTION_TYPE_IDS.RADIO, ['Uno', 'Dos', 'Tres', label]);
    const lugares = alumnos(80).map((a) =>
      paraElAlumno(ejercicio([q]), a).questions[0].options.findIndex((o) => o.label === label)
    );

    expect(new Set(lugares).size).toBe(4);
  });

  it('verdadero/falso queda en su orden', () => {
    const q = pregunta(6, QUESTION_TYPE_IDS.TRUE_FALSE, ['Verdadero', 'Falso']);

    for (const a of alumnos(40)) expect(paraElAlumno(ejercicio([q]), a).questions[0].options).toEqual(q.options);
  });
});

describe('ordenar pasos', () => {
  const pasos = () => ({
    ...pregunta(8, QUESTION_TYPE_IDS.ORDERING, ['Primero', 'Segundo', 'Tercero'], 0),
    settings: { items: ['Primero', 'Segundo', 'Tercero'] }
  });

  it('nunca le llega ya ordenada a quien la tiene que ordenar', () => {
    for (const a of alumnos(200)) {
      const [vista] = paraElAlumno(ejercicio([pasos()]), a).questions;

      expect(vista.options.map((o) => o.label)).not.toEqual(['Primero', 'Segundo', 'Tercero']);
      expect(vista.settings.items).not.toEqual(['Primero', 'Segundo', 'Tercero']);
    }
  });

  it('en la revisión se ve en su orden; si puede volver a intentar, no', () => {
    const entregado = (allowMultipleAttempts: boolean) =>
      paraElAlumno(ejercicio([pasos()], { isComplete: true, allowMultipleAttempts }), 'alumno-1').questions[0];

    expect(entregado(false)).toEqual(pasos());
    expect(entregado(true).options).not.toEqual(pasos().options);
  });
});

describe('al guardar y al imprimir', () => {
  it('lo que escribe el asistente se guarda mezclado, y verdadero/falso no', () => {
    const lugares = Array.from({ length: 2000 }, () =>
      lugarDe({ options: alGuardar(deUna().options, QUESTION_TYPE_IDS.RADIO) })
    );
    for (const veces of reparto(lugares, 4)) expect(Math.abs(veces - 500)).toBeLessThan(110);

    const vf = pregunta(1, QUESTION_TYPE_IDS.TRUE_FALSE, ['Verdadero', 'Falso']).options;
    expect(alGuardar(vf, QUESTION_TYPE_IDS.TRUE_FALSE)).toEqual(vf);
  });

  it('en la hoja impresa varía de una pregunta a otra y no de una impresión a otra', () => {
    const hoja = () =>
      Array.from({ length: 200 }, (_, i) => paraImprimir(deUna().options, i + 1).findIndex((o) => o.isCorrect));

    expect(hoja()).toEqual(hoja());
    expect(new Set(hoja()).size).toBe(4);
  });
});
