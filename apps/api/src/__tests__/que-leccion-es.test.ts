/**
 * Escribir la lección que la docente tiene abierta, y decir cuando se pisa otra.
 *
 * ── De dónde sale ────────────────────────────────────────────────────────────
 *
 * El 2026-12-28 se repitió en local, mensaje por mensaje, la sesión de una
 * docente que armaba un curso lección por lección: crea una, la abre, y escribe
 * «esta lección es para…». Dos de cada cuatro veces el asistente entendió «esta
 * lección» como la última que había escrito ÉL: le pisó el contenido y dejó
 * vacía la que estaba en pantalla.
 *
 * Y el 18/12, en producción, reescribió cinco lecciones para poder armar un
 * cuestionario y en la respuesta contó sólo las preguntas.
 *
 * Datos inventados.
 */
import { ContentType } from '@cio/utils/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/utils/redis/redis', () => ({ redis: {} }));

vi.mock('@api/services/course/section', () => ({
  listCourseSections: vi.fn(),
  createCourseSection: vi.fn(),
  updateCourseSectionService: vi.fn(),
  deleteCourseSectionService: vi.fn()
}));

vi.mock('@cio/db/queries/course/content', () => ({ getCourseContentItems: vi.fn() }));

vi.mock('@api/services/lesson/lesson', () => ({
  createLesson: vi.fn(),
  getLesson: vi.fn(),
  updateLessonService: vi.fn(),
  deleteLessonService: vi.fn()
}));

vi.mock('@api/services/lesson-language', () => ({ upsertLessonLanguageService: vi.fn() }));

vi.mock('@cio/db/queries/lesson', async (original) => ({
  ...(await original<typeof import('@cio/db/queries/lesson')>()),
  updateLesson: vi.fn(async () => undefined)
}));

vi.mock('@cio/db/queries/agent/chat-document', async (original) => ({
  ...(await original<typeof import('@cio/db/queries/agent/chat-document')>()),
  listCourseSources: vi.fn()
}));

vi.mock('@api/services/agent/chat-context', async (original) => ({
  ...(await original<typeof import('@api/services/agent/chat-context')>()),
  verifyLessonBelongsToCourse: vi.fn()
}));

import { listCourseSources } from '@cio/db/queries/agent/chat-document';
import { getCourseContentItems } from '@cio/db/queries/course/content';
import { listCourseSections } from '@api/services/course/section';
import { upsertLessonLanguageService } from '@api/services/lesson-language';
import { getLesson } from '@api/services/lesson/lesson';
import { buildAgentTools } from '@api/services/agent/chat-tools';
import { lineasDelRegistro, registroVacio } from '@api/services/agent/round-ledger';

const SECCION = '11111111-1111-4111-8111-111111111111';
const ESCRITA = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ABIERTA = 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const TITULOS: Record<string, string> = { [ESCRITA]: 'Tipos de clientes', [ABIERTA]: 'Gestión emocional' };
const REVISADA = '<p data-block-id="b1">Los cinco perfiles que la docente ya corrigió.</p>';
const NUEVA = '<p>El enojo del cliente no es con vos.</p>';
const OPCIONES = { toolCallId: 'llamada', messages: [] };

type Herramienta = { execute: (args: unknown, opciones: unknown) => Promise<Record<string, unknown>> };

/** Lo guardado en la base de mentira: cambia con cada escritura, como la de verdad. */
let guardado: Record<string, string>;
let registro = registroVacio();

const escribirLeccion = vi.fn();

function herramientas(opciones: Record<string, unknown> = {}) {
  return buildAgentTools('org', 'usuario', 'curso', [], {
    registro,
    escribirLeccion,
    leccionAbierta: ABIERTA,
    ...opciones
  } as never) as Record<string, Herramienta>;
}

beforeEach(() => {
  vi.clearAllMocks();
  registro = registroVacio();
  guardado = { [ESCRITA]: REVISADA, [ABIERTA]: '' };

  vi.mocked(listCourseSections).mockResolvedValue([
    { id: SECCION, title: 'Quejas', order: 0, createdAt: '2026-01-01T00:00:00Z' }
  ] as never);
  vi.mocked(getCourseContentItems).mockResolvedValue(
    [ESCRITA, ABIERTA].map((id, order) => ({
      id,
      type: ContentType.Lesson,
      title: TITULOS[id],
      sectionId: SECCION,
      order,
      hasNoteContent: !!guardado[id],
      questionCount: null
    })) as never
  );
  vi.mocked(listCourseSources).mockResolvedValue([] as never);
  vi.mocked(getLesson).mockImplementation(
    async (id: string) =>
      ({ id, title: TITULOS[id], order: 0, lessonLanguages: [{ locale: 'es', content: guardado[id] }] }) as never
  );
  vi.mocked(upsertLessonLanguageService).mockImplementation(async (id, { content }) => {
    guardado[id] = content ?? '';
    return {} as never;
  });
  escribirLeccion.mockResolvedValue({
    html: NUEVA,
    material: [],
    fuentesUsadas: [],
    fuentesNoEncontradas: [],
    recortadas: []
  });
});

const reescribirLaOtra = (tools: Record<string, Herramienta>) =>
  tools.write_lesson.execute({ lessonId: 'S1.L1', brief: 'La gestión emocional del vendedor.', sources: [] }, OPCIONES);

describe('con una lección vacía abierta, pisar OTRA que ya tiene contenido', () => {
  it('no escribe nada, no paga el escritor, y dice cuál es «esta lección»', async () => {
    const resultado = await reescribirLaOtra(herramientas());

    expect(resultado.ok).toBe(false);
    expect(escribirLeccion).not.toHaveBeenCalled();
    expect(guardado[ESCRITA]).toBe(REVISADA);

    const aviso = String(resultado.error);

    expect(aviso).toContain('"Gestión emocional" (S1.L2)');
    expect(aviso).toContain('EMPTY');
    expect(aviso).toContain('REPLACE "Tipos de clientes"');
  });

  it('tampoco con el cuerpo tipeado por el modelo', async () => {
    const resultado = await herramientas().update_lesson_content.execute(
      { lessonId: 'S1.L1', content: NUEVA },
      OPCIONES
    );

    expect(resultado.ok).toBe(false);
    expect(guardado[ESCRITA]).toBe(REVISADA);
  });

  it('si de verdad le pidieron ésa, la misma llamada repetida pasa', async () => {
    const tools = herramientas();

    await reescribirLaOtra(tools);
    const segunda = await reescribirLaOtra(tools);

    expect(segunda).toMatchObject({ contentWritten: true, title: 'Tipos de clientes' });
  });

  it('escribir la que está abierta pasa a la primera', async () => {
    const resultado = await herramientas().write_lesson.execute(
      { lessonId: 'S1.L2', brief: 'La gestión emocional del vendedor.', sources: [] },
      OPCIONES
    );

    expect(resultado).toMatchObject({ contentWritten: true, title: 'Gestión emocional' });
    expect(guardado[ESCRITA]).toBe(REVISADA);
  });
});

describe('cuándo no corresponde preguntar', () => {
  it('la abierta ya tiene contenido: reescribir otra es un pedido como cualquiera', async () => {
    guardado[ABIERTA] = '<p>Ya escrita.</p>';

    expect(await reescribirLaOtra(herramientas())).toMatchObject({ contentWritten: true });
  });

  it('no hay ninguna abierta', async () => {
    expect(await reescribirLaOtra(herramientas({ leccionAbierta: undefined }))).toMatchObject({ contentWritten: true });
  });

  it('la otra está vacía: no se pisa nada', async () => {
    guardado[ESCRITA] = '<p></p>';

    expect(await reescribirLaOtra(herramientas())).toMatchObject({ contentWritten: true });
  });

  it('se está construyendo un plan aprobado: la orden no es «esta lección»', async () => {
    expect(await reescribirLaOtra(herramientas({ isBuilding: true }))).toMatchObject({ contentWritten: true });
  });

  it('el plan aprobado manda reescribirla', async () => {
    const tools = herramientas({ accionPorLeccion: new Map([[ESCRITA, 'rewrite']]) });

    expect(await reescribirLaOtra(tools)).toMatchObject({ contentWritten: true });
  });
});

describe('pisar una lección se registra y se le dice al modelo', () => {
  it('reescribir', async () => {
    const resultado = await reescribirLaOtra(herramientas({ leccionAbierta: ESCRITA }));

    expect(resultado).toMatchObject({ replacedExistingContent: true });
    expect(String(resultado.tellTheTeacher)).toContain('REPLACED');
    expect(lineasDelRegistro(registro)).toEqual(['Reescribió «Tipos de clientes»']);
  });

  it('escribir una vacía no', async () => {
    const resultado = await herramientas().write_lesson.execute(
      { lessonId: 'S1.L2', brief: 'La gestión emocional del vendedor.', sources: [] },
      OPCIONES
    );

    expect(resultado).not.toHaveProperty('replacedExistingContent');
    expect(lineasDelRegistro(registro)).toEqual(['Escribió «Gestión emocional»']);
  });
});

describe('el texto se guarda y se busca en español, y no hay cómo pedir otra cosa', () => {
  it('lo guarda en español', async () => {
    await herramientas().write_lesson.execute({ lessonId: 'S1.L2', brief: 'x', sources: [], locale: 'en' }, OPCIONES);

    expect(upsertLessonLanguageService).toHaveBeenCalledWith(ABIERTA, expect.objectContaining({ locale: 'es' }));
    expect(escribirLeccion).toHaveBeenCalledWith(expect.objectContaining({ locale: 'es' }));
  });
});
