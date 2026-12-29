/**
 * Lo que al asistente le sale mal queda en la auditoría.
 *
 * Una ronda responde 200 apenas empieza, así que el middleware nunca ve lo que
 * falla después: estaba sólo en el log. Acá se mira qué fila queda, y sobre todo
 * qué NO queda en ella: el contenido de la lección o de la consulta.
 */
import {
  APICallError,
  InvalidToolInputError,
  RetryError,
  stepCountIs,
  streamText,
  tool,
  TypeValidationError,
  type ToolSet
} from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { RecordIncidentParams } from '@api/services/audit';
import { AppError } from '@api/utils/errors';

vi.mock('@api/services/audit', () => ({ recordIncident: vi.fn(async () => {}) }));

const { conCausa, conRegistroDeFallos, crearRegistroDeFallos, MAX_FALLOS_POR_RONDA } = await import(
  '@api/services/agent/fallos-del-asistente'
);

const CURSO = '00000000-0000-4000-8000-00000000c002';
const LECCION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONTENIDO = 'TEXTO-DE-LA-LECCION';

const IDENTIDAD = {
  orgId: '00000000-0000-4000-8000-00000000e002',
  userId: '00000000-0000-4000-8000-00000000a002',
  userLabel: 'docente@almacen-demo.test',
  userRole: null,
  orgRole: 1,
  sessionId: '00000000-0000-4000-8000-00000000b002',
  ip: '192.0.2.10',
  device: 'desktop',
  browser: 'Chrome',
  userAgent: 'prueba'
};

function registro(rol: 'docente' | 'alumno' = 'docente') {
  const filas: RecordIncidentParams[] = [];
  const fallos = crearRegistroDeFallos({
    identidad: IDENTIDAD,
    courseId: CURSO,
    conversationId: 'conversacion-1',
    rol,
    paso: () => 3,
    registrar: async (fila) => void filas.push(fila)
  });

  return { filas, fallos };
}

/** Corre una herramienta armada a mano, envuelta como en la ronda. */
async function correr(execute: (entrada: unknown) => unknown, entrada: unknown = {}) {
  const { filas, fallos } = registro();
  const herramientas = conRegistroDeFallos({ write_lesson: { execute } } as unknown as ToolSet, fallos);
  const envuelta = (herramientas.write_lesson as unknown as { execute: (e: unknown, o: unknown) => Promise<unknown> })
    .execute;
  const salida = await envuelta(entrada, {}).then(
    (valor) => ({ valor }),
    (error: unknown) => ({ error })
  );

  return { filas, fallos, salida };
}

function errorDeDrizzle() {
  const error = new Error(`Failed query: insert into lesson values ($1)\nparams: ${CONTENIDO}`);
  error.cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });

  return error;
}

function errorDelProveedor() {
  return new APICallError({
    message: 'This model is currently experiencing high demand.',
    url: 'https://proveedor.example.com',
    requestBodyValues: { prompt: CONTENIDO },
    statusCode: 503
  });
}

describe('una herramienta que falla', () => {
  it('deja quién, en qué curso y conversación, qué herramienta y por qué', async () => {
    const fallo = { ok: false, error: 'Nothing was created: none of those lessons has content yet.' };
    const { filas, salida } = await correr(() => fallo, { lessonId: LECCION, content: CONTENIDO });

    // Al modelo le llega lo mismo de siempre.
    expect(salida).toEqual({ valor: fallo });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      kind: 'ASSISTANT_TOOL_FAILED',
      source: 'BACKEND',
      message: 'write_lesson: Nothing was created: none of those lessons has content yet.',
      route: '/agent/chat',
      orgId: IDENTIDAD.orgId,
      userLabel: IDENTIDAD.userLabel,
      sessionId: IDENTIDAD.sessionId,
      metadata: {
        courseId: CURSO,
        conversationId: 'conversacion-1',
        rol: 'docente',
        paso: 3,
        herramienta: 'write_lesson',
        ids: { lessonId: LECCION }
      }
    });
  });

  it('no guarda lo que se le pidió escribir', async () => {
    const { filas } = await correr(() => ({ ok: false, error: 'no se pudo' }), {
      lessonId: LECCION,
      content: CONTENIDO
    });

    expect(JSON.stringify(filas)).not.toContain(CONTENIDO);
  });

  it('con la base caída dice la causa real, aunque al modelo se le haya dicho otra cosa', async () => {
    const paraElModelo = 'write_lesson failed because of an invalid or unknown ID.';
    const { filas } = await correr(() => conCausa({ ok: false, error: paraElModelo }, errorDeDrizzle()));

    expect(filas[0]).toMatchObject({ message: `write_lesson: ${paraElModelo}`, code: 'ECONNREFUSED' });
    expect(filas[0]!.metadata!.causa).toContain('connect ECONNREFUSED');
    expect(filas[0]!.stack).toMatch(/^\s+at /);
    expect(JSON.stringify(filas)).not.toContain(CONTENIDO);
  });

  it('un rechazo esperable lleva su código y no lleva el camino del código', async () => {
    const { filas } = await correr(() =>
      conCausa({ ok: false, error: 'locked' }, new AppError('locked', 'LESSON_LOCKED', 403))
    );

    expect(filas[0]).toMatchObject({ code: 'LESSON_LOCKED', stack: null });
    expect(filas[0]!.metadata).not.toHaveProperty('causa');
  });

  it('si tira, se anota y sigue tirando: una sola vez, aunque el error también llegue a la respuesta', async () => {
    const error = new Error('no se pudo leer');
    const { filas, fallos, salida } = await correr(() => {
      throw error;
    });

    fallos.enLaRespuesta(error);

    expect(salida).toEqual({ error });
    expect(filas).toHaveLength(1);
    expect(filas[0]!.kind).toBe('ASSISTANT_TOOL_FAILED');
  });
});

describe('lo que no es un fallo', () => {
  it.each([
    ['lo que salió bien', { ok: true }],
    ['una negativa deliberada', { updated: false, note: 'sin cambios' }],
    ['un texto', 'listo'],
    ['nada', undefined]
  ])('%s no deja fila', async (_, resultado) => {
    expect((await correr(() => resultado)).filas).toEqual([]);
  });

  it('una herramienta sin execute (la corre el proveedor) pasa igual', () => {
    const sinExecute = { type: 'provider' } as never;

    expect(conRegistroDeFallos({ buscar: sinExecute }, registro().fallos).buscar).toBe(sinExecute);
  });
});

describe('la respuesta que se corta', () => {
  it('el proveedor saturado, tras los reintentos: motivo y estado, sin el pedido', () => {
    const { filas, fallos } = registro('alumno');
    const error = errorDelProveedor();

    fallos.enLaRespuesta(
      new RetryError({ message: 'Failed after 2 attempts', reason: 'maxRetriesExceeded', errors: [error] })
    );

    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      kind: 'ASSISTANT_ROUND_FAILED',
      message: 'This model is currently experiencing high demand.',
      code: 'AI_APICallError',
      metadata: { rol: 'alumno', estadoDelProveedor: 503 }
    });
    expect(JSON.stringify(filas)).not.toContain(CONTENIDO);
  });

  it('una llamada con datos inválidos dice qué campo, no qué valor, y no cuenta como corte', () => {
    const { filas, fallos } = registro();
    const value = { lessonId: LECCION, content: { texto: CONTENIDO } };
    const { error: deZod } = z.object({ content: z.string() }).safeParse(value);
    const error = new InvalidToolInputError({
      toolName: 'write_lesson',
      toolInput: JSON.stringify(value),
      cause: new TypeValidationError({ value, cause: deZod })
    });

    // El SDK avisa del mismo error por la entrada y, como texto, por la salida.
    fallos.enLaRespuesta(error);
    fallos.enLaRespuesta(`${error.name}: ${error.message}`);

    expect(filas).toHaveLength(1);
    expect(filas[0]!.kind).toBe('ASSISTANT_TOOL_FAILED');
    expect(filas[0]!.message).toMatch(/^write_lesson: .*content: /);
    expect(JSON.stringify(filas)).not.toContain(CONTENIDO);
  });
});

describe('con el SDK de verdad', () => {
  it('una herramienta del alumno que tira llega también a la respuesta: queda una sola fila', async () => {
    const { filas, fallos } = registro('alumno');
    const uso = { inputTokens: { total: 1 }, outputTokens: { total: 1 } } as never;
    const avisos: unknown[] = [];
    const resultado = streamText({
      model: new MockLanguageModelV4({
        doStream: async () => ({
          stream: simulateReadableStream({
            chunks: [
              { type: 'stream-start', warnings: [] },
              { type: 'tool-call', toolCallId: 'c1', toolName: 'read_lesson', input: '{}' },
              { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage: uso }
            ]
          })
        })
      }),
      prompt: 'hola',
      stopWhen: stepCountIs(1),
      tools: conRegistroDeFallos(
        {
          read_lesson: tool({
            inputSchema: z.object({}),
            execute: async () => {
              throw new Error('la base no contestó');
            }
          })
        },
        fallos
      )
    });

    for await (const parte of resultado.toUIMessageStream({
      onError: (error) => {
        avisos.push(error);
        fallos.enLaRespuesta(error);

        return 'error';
      }
    })) {
      void parte;
    }

    // Si el SDK dejara de avisar por acá, esta prueba no probaría nada.
    expect(avisos.length).toBeGreaterThan(0);
    expect(filas.map((fila) => [fila.kind, fila.message])).toEqual([
      ['ASSISTANT_TOOL_FAILED', 'read_lesson: la base no contestó']
    ]);
  });
});

describe('el mismo motivo, varias veces', () => {
  it('dos llamadas que fallan igual son dos fallos', () => {
    const { filas, fallos } = registro();

    fallos.enUnaHerramienta({ herramienta: 'read_lesson', error: new Error('la base no contestó') });
    fallos.enUnaHerramienta({ herramienta: 'read_lesson', error: new Error('la base no contestó') });

    expect(filas).toHaveLength(2);
  });

  it('un corte distinto después de un fallo no se confunde con un eco', () => {
    const { filas, fallos } = registro();

    fallos.enUnaHerramienta({ herramienta: 'read_lesson', error: new Error('la base no contestó') });
    fallos.enLaRespuesta(errorDelProveedor());
    // Nuestro propio mensaje, de vuelta.
    fallos.enLaRespuesta(new Error('Error del agente: This model is currently experiencing high demand.'));

    expect(filas.map((fila) => fila.kind)).toEqual(['ASSISTANT_TOOL_FAILED', 'ASSISTANT_ROUND_FAILED']);
  });
});

describe('nunca molesta a la ronda', () => {
  it('un modelo trabado no llena la tabla', () => {
    const { filas, fallos } = registro();

    for (let i = 0; i < MAX_FALLOS_POR_RONDA + 40; i++) {
      fallos.enUnaHerramienta({ herramienta: 'write_lesson', motivo: 'otra vez' });
    }

    expect(filas).toHaveLength(MAX_FALLOS_POR_RONDA);
  });

  it('si la auditoría falla, la herramienta contesta igual', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fallos = crearRegistroDeFallos({
      identidad: IDENTIDAD,
      courseId: CURSO,
      rol: 'docente',
      paso: () => 1,
      registrar: async () => {
        throw new Error('Postgres caído');
      }
    });

    expect(() => fallos.enUnaHerramienta({ herramienta: 'write_lesson', motivo: 'x' })).not.toThrow();
    await vi.waitFor(() => expect(consola).toHaveBeenCalled());
    consola.mockRestore();
  });
});
