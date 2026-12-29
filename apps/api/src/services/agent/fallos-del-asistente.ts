/**
 * Lo que al asistente le salió mal, en la auditoría.
 *
 * ── Por qué ──────────────────────────────────────────────────────────────────
 *
 * Una ronda es UN request que responde 200 apenas empieza a contestar, así que
 * el middleware la ve siempre bien. Lo que falla después —una herramienta que no
 * pudo, el proveedor que no contesta y corta la respuesta— quedaba sólo en el
 * log del servidor: para enterarse había que entrar a leerlo. Lo que el
 * asistente SÍ cambió ya se audita (`auditoria-del-asistente.ts`); esto es la
 * otra mitad.
 *
 * ── Dos clases, porque no significan lo mismo ────────────────────────────────
 *
 * - `ASSISTANT_ROUND_FAILED`: la respuesta se cortó. La persona vio un error.
 * - `ASSISTANT_TOOL_FAILED`: una herramienta devolvió un error. El modelo lo lee
 *   y casi siempre se corrige solo en la misma ronda: la persona puede no haber
 *   visto nada.
 *
 * ── Qué NO se guarda ─────────────────────────────────────────────────────────
 *
 * El contenido. Ni lo que se le pidió a la herramienta (una lección entera) ni
 * lo que escribió la persona: sólo los ids, el motivo y el camino del código.
 * Hay errores que traen ese contenido ADENTRO del mensaje —los de validación del
 * SDK, los de Drizzle con sus parámetros—, y de ésos se guarda la causa limpia.
 */
import {
  APICallError,
  InvalidToolInputError,
  JSONParseError,
  NoSuchToolError,
  RetryError,
  TypeValidationError,
  type ToolSet
} from 'ai';

import type { IdentidadDelPedido } from '@api/services/agent/auditoria-del-asistente';
import { recordIncident, type RecordIncidentParams } from '@api/services/audit';
import { AppError } from '@api/utils/errors';

/**
 * Un modelo trabado puede repetir la misma llamada mala muchas veces. Con esto
 * alcanza para ver que se trabó, sin que una ronda llene la tabla.
 */
export const MAX_FALLOS_POR_RONDA = 25;

const MAX_CAUSA = 300;

/**
 * El error de verdad detrás de lo que se le devolvió al modelo. Al modelo le
 * llega un texto escrito para él («call get_course_structure…»), que tapa, por
 * ejemplo, que la base no contestó. Va aparte y no en el objeto: lo que se
 * agregue ahí lo lee el modelo.
 */
const causas = new WeakMap<object, unknown>();

export function conCausa<T extends object>(fallo: T, error: unknown): T {
  causas.set(fallo, error);

  return fallo;
}

function comoObjeto(valor: unknown): Record<string, unknown> | undefined {
  return typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>) : undefined;
}

function comoTexto(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.trim() ? valor : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** De lo que se le pidió a la herramienta, sólo los ids: sobre qué pieza era. */
function idsDelPedido(entrada: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(comoObjeto(entrada) ?? {}).filter(
      (par): par is [string, string] => typeof par[1] === 'string' && UUID.test(par[1])
    )
  );
}

/** Sólo el camino del código: el primer renglón de un stack repite el mensaje, con lo que traiga. */
function caminoDelCodigo(error: unknown): string | null {
  if (!(error instanceof Error) || error instanceof AppError) return null;

  const camino = (error.stack ?? '').split('\n').filter((renglon) => /^\s+at /.test(renglon));

  return camino.length > 0 ? camino.join('\n') : null;
}

/** Los problemas de forma que encontró zod, sin los valores: qué campo y qué le pasa. */
function problemasDeForma(error: unknown): string | undefined {
  for (let actual = comoObjeto(error), i = 0; actual && i < 5; actual = comoObjeto(actual.cause), i++) {
    if (!Array.isArray(actual.issues)) continue;

    return actual.issues
      .slice(0, 5)
      .map((problema: { path?: unknown[]; message?: string; code?: string }) => {
        return `${problema.path?.join('.') || '(raíz)'}: ${problema.message ?? problema.code ?? 'inválido'}`;
      })
      .join('; ');
  }

  return undefined;
}

/** Drizzle pone la consulta y sus parámetros en el mensaje; lo que pasó está en `cause`. */
function traeLaConsulta(mensaje: string): boolean {
  return /^Failed query:/i.test(mensaje) || /\bparams:\s/i.test(mensaje);
}

function motivoSinContenido(error: unknown): string {
  if (RetryError.isInstance(error)) return motivoSinContenido(error.lastError ?? error.message);

  if (TypeValidationError.isInstance(error) || JSONParseError.isInstance(error)) {
    return `respuesta con una forma inesperada: ${problemasDeForma(error) ?? 'no se pudo leer'}`;
  }

  const mensaje = error instanceof Error ? error.message : String(error);

  if (!traeLaConsulta(mensaje)) return mensaje;

  const causa = comoTexto(comoObjeto((error as Error).cause)?.message);

  return `falló una consulta a la base: ${causa?.slice(0, MAX_CAUSA) ?? 'sin detalle'}`;
}

function codigoDelError(error: unknown): string | null {
  const real = RetryError.isInstance(error) ? error.lastError : error;
  const objeto = comoObjeto(real);
  const codigo = comoTexto(objeto?.code) ?? comoTexto(comoObjeto(objeto?.cause)?.code);

  if (codigo) return codigo;

  return real instanceof Error && real.name !== 'Error' ? real.name : null;
}

/** Con qué estado contestó el proveedor de IA (503: saturado, 429: cupo…). */
function estadoDelProveedor(error: unknown): number | undefined {
  const real = RetryError.isInstance(error) ? error.lastError : error;

  return APICallError.isInstance(real) ? real.statusCode : undefined;
}

export interface FallosDeLaRonda {
  /** Una herramienta devolvió un error, o tiró. */
  enUnaHerramienta(fallo: { herramienta: string; entrada?: unknown; motivo?: string; error?: unknown }): void;
  /** Un error llegó hasta la respuesta: la cortó, o es de una herramienta que ya se anotó. */
  enLaRespuesta(error: unknown): void;
}

export function crearRegistroDeFallos(params: {
  identidad: IdentidadDelPedido;
  courseId: string;
  conversationId?: string | null;
  rol: 'docente' | 'alumno';
  paso: () => number;
  /** Para escribir sin la base en los tests. */
  registrar?: (fila: RecordIncidentParams) => Promise<void>;
}): FallosDeLaRonda {
  const registrar = params.registrar ?? recordIncident;
  const { orgId, userId, userLabel, sessionId, ip, device, browser, userAgent } = params.identidad;
  // El SDK avisa del mismo problema más de una vez. Ver `yaAnotado`.
  const anotados = new WeakSet<object>();
  const textos: string[] = [];
  let cuantos = 0;

  function anotar(
    fila: Pick<RecordIncidentParams, 'kind' | 'message' | 'code' | 'stack'>,
    detalle: Record<string, unknown>
  ): void {
    cuantos += 1;
    if (cuantos > MAX_FALLOS_POR_RONDA) return;

    // Sin `await`: la ronda sigue, y la auditoría no puede demorarla ni romperla.
    void registrar({
      ...fila,
      source: 'BACKEND',
      method: 'POST',
      route: '/agent/chat',
      orgId,
      userId,
      userLabel,
      sessionId,
      ip,
      device,
      browser,
      userAgent,
      metadata: {
        courseId: params.courseId,
        ...(params.conversationId ? { conversationId: params.conversationId } : {}),
        rol: params.rol,
        paso: params.paso(),
        ...detalle
      }
    }).catch((error: unknown) => console.error('[agent.chat] no se pudo auditar un fallo del asistente:', error));
  }

  /**
   * Si de ese error ya quedó una fila; si no, lo recuerda. Medido con el SDK 7:
   *
   * - lo que tira una herramienta vuelve por la respuesta, el MISMO objeto;
   * - una llamada mal armada vuelve además como texto («AI_NoSuchToolError: …»);
   * - lo que corta la respuesta vuelve como un `Error` común con el mensaje que
   *   le devolvimos nosotros («Error del agente: …»).
   *
   * Los dos últimos son ecos: terminan con un mensaje ya anotado. Sin esto, cada
   * herramienta inventada figuraba además como una respuesta cortada.
   */
  function yaAnotado(error: unknown): boolean {
    const objeto = comoObjeto(error);

    if (objeto && anotados.has(objeto)) return true;

    const texto = error instanceof Error ? error.message : comoTexto(error);
    const puedeSerEco = !objeto || (error instanceof Error && error.name === 'Error');

    if (texto && puedeSerEco && textos.some((anotado) => texto.endsWith(anotado))) return true;

    if (objeto) anotados.add(objeto);
    if (texto) textos.push(texto);

    return false;
  }

  return {
    enUnaHerramienta({ herramienta, entrada, motivo, error }) {
      // Cada llamada cuenta, aunque el motivo se repita: se recuerda, no se filtra.
      yaAnotado(error);

      const causa = error === undefined ? undefined : motivoSinContenido(error);
      const mensaje = motivo ?? causa ?? 'sin motivo';
      const ids = idsDelPedido(entrada);

      anotar(
        {
          kind: 'ASSISTANT_TOOL_FAILED',
          message: `${herramienta}: ${mensaje}`,
          code: codigoDelError(error),
          stack: caminoDelCodigo(error)
        },
        {
          herramienta,
          ...(Object.keys(ids).length > 0 ? { ids } : {}),
          // Sólo cuando al modelo se le dijo otra cosa.
          ...(causa && causa !== mensaje ? { causa: causa.slice(0, MAX_CAUSA) } : {})
        }
      );
    },

    enLaRespuesta(error) {
      if (yaAnotado(error)) return;

      // El modelo llamó mal a una herramienta: no llegó a correr. No corta la ronda.
      if (InvalidToolInputError.isInstance(error) || NoSuchToolError.isInstance(error)) {
        const motivo = InvalidToolInputError.isInstance(error)
          ? `el modelo la llamó con datos inválidos (${problemasDeForma(error) ?? 'no se pudieron leer'})`
          : 'el modelo llamó a una herramienta que no existe';

        anotar(
          { kind: 'ASSISTANT_TOOL_FAILED', message: `${error.toolName}: ${motivo}`, code: error.name, stack: null },
          { herramienta: error.toolName }
        );

        return;
      }

      const estado = estadoDelProveedor(error);

      anotar(
        {
          kind: 'ASSISTANT_ROUND_FAILED',
          message: motivoSinContenido(error),
          code: codigoDelError(error),
          stack: caminoDelCodigo(error)
        },
        estado === undefined ? {} : { estadoDelProveedor: estado }
      );
    }
  };
}

/**
 * Las mismas herramientas, con sus fallos anotados. No cambia lo que devuelven
 * ni lo que tiran: mira y deja pasar.
 *
 * Sólo cuenta `ok: false` (o que tire). Las negativas deliberadas —`updated:
 * false`, una relectura de más— son el asistente funcionando como tiene que ser.
 */
export function conRegistroDeFallos<T extends ToolSet>(herramientas: T, fallos: FallosDeLaRonda): T {
  const envueltas: ToolSet = {};

  for (const [nombre, herramienta] of Object.entries(herramientas)) {
    const original = (herramienta as { execute?: (...args: never[]) => unknown }).execute;

    if (typeof original !== 'function') {
      envueltas[nombre] = herramienta;
      continue;
    }

    envueltas[nombre] = {
      ...herramienta,
      execute: async (...args: never[]) => {
        let resultado: unknown;

        try {
          resultado = await original(...args);
        } catch (error) {
          fallos.enUnaHerramienta({ herramienta: nombre, entrada: args[0], error });
          throw error;
        }

        const objeto = comoObjeto(resultado);

        if (objeto?.ok === false) {
          fallos.enUnaHerramienta({
            herramienta: nombre,
            entrada: args[0],
            motivo: comoTexto(objeto.error) ?? comoTexto(objeto.note) ?? comoTexto(objeto.reason),
            error: causas.get(objeto)
          });
        }

        return resultado;
      }
    } as ToolSet[string];
  }

  return envueltas as T;
}
