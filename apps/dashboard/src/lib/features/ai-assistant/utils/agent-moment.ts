import type { LoQueHaceAhora } from './activity';
import { getAgentToolName, getAgentToolStatus, isAgentToolPart } from './tool-parts';

/**
 * El momento del agente: qué ícono va en la línea, qué pose toma la marca y qué
 * pasos lleva.
 *
 * Es la misma familia que el agente de la plataforma de RRHH (los mismos dibujos
 * y las mismas frases, para que quien usa las dos sienta que habla con el mismo
 * agente), con las herramientas y los cierres de este chat. Acá va sólo la
 * cuenta, sin dibujo: lo que se ve está en `agent-status-icon.svelte` y
 * `agent-mark.svelte`.
 */

/** Cinco de mientras trabaja, dos de «te toca a vos» y tres de cuando terminó. */
export type IconoDelEstado =
  | 'pensando'
  | 'consultando'
  | 'cambiando'
  | 'redactando'
  | 'escribiendo'
  | 'pregunta'
  | 'confirmar'
  | 'listo'
  | 'cortado'
  | 'fallo';

/** Lo que dice la marca con su forma. `saluda`: cuando recibe sin conversación, una vez. */
export type PoseDeLaMarca =
  | 'reposo'
  | 'pensando'
  | 'consultando'
  | 'cambiando'
  | 'redactando'
  | 'espera'
  | 'termino'
  | 'fallo'
  | 'saluda';

/** Lo que deja el punto de un paso: hueco si consultó, lleno si cambió algo. */
export type ClaseDelPaso = 'CONSULTA' | 'CAMBIO';

export interface PasoDelAgente {
  /** El nombre de la herramienta: con él se arma lo que dice el punto al pasarle el mouse. */
  nombre: string;
  clase: ClaseDelPaso;
  enCurso: boolean;
  fallo: boolean;
}

/**
 * Cómo terminó una respuesta. Bien; le toca a la docente (le preguntó algo, le
 * dejó un plan para aprobar o un cambio para confirmar); la paró ella; se cortó
 * con trabajo por hacer («Continuar»); o no pudo responder.
 */
export type Cierre =
  | { tipo: 'LISTO' }
  | { tipo: 'PREGUNTA'; preguntas: number }
  | { tipo: 'POR_APROBAR' }
  | { tipo: 'POR_CONFIRMAR'; cambios: number }
  | { tipo: 'PARADO' }
  | { tipo: 'POR_SEGUIR' }
  | { tipo: 'FALLO' };

/** Herramientas que se muestran como tarjeta propia (el plan, los formularios) y no como paso. */
const TARJETAS = new Set(['generate_course_plan', 'ask_template_questions', 'ask_discovery_questions']);

/**
 * Las que sólo miran: leer, buscar, inspeccionar, comprobar. Una herramienta que
 * no entra acá cuenta como cambio: un punto lleno de más se nota y se corrige;
 * un cambio que se dibuja como consulta esconde lo que pasó.
 */
const CONSULTA = /^(get|read|search|fetch|inspect|analyze|check|list|find)_|^confirm_change_applied$/;

/** Las que escriben el contenido de una lección o sus preguntas: el lápiz, no la luz que viaja. */
const REDACCION = new Set([
  'write_lesson',
  'write_questions',
  'edit_lesson_content',
  'update_lesson_content',
  'replace_lesson_block'
]);

export function claseDeLaHerramienta(nombre: string): ClaseDelPaso {
  return CONSULTA.test(nombre) ? 'CONSULTA' : 'CAMBIO';
}

export function iconoDeLaHerramienta(nombre: string): IconoDelEstado {
  if (CONSULTA.test(nombre)) return 'consultando';

  return REDACCION.has(nombre) ? 'redactando' : 'cambiando';
}

/** Los pasos de un mensaje, en el orden en que pasaron. Las tarjetas no son pasos. */
export function pasosDelMensaje(partes: readonly unknown[]): PasoDelAgente[] {
  return partes.flatMap((parte): PasoDelAgente[] => {
    if (!isAgentToolPart(parte)) return [];

    const nombre = getAgentToolName(parte);

    if (!nombre || TARJETAS.has(nombre)) return [];

    const estado = getAgentToolStatus(parte);

    return [
      {
        nombre,
        clase: claseDeLaHerramienta(nombre),
        enCurso: estado === 'in_progress' || estado === 'pending',
        fallo: estado === 'failed'
      }
    ];
  });
}

/** Cuántos puntos entran en el panel más angosto: los demás se cuentan en «+N». */
export const PUNTOS_A_LA_VISTA = 12;

/** Los últimos puntos, y cuántos quedaron antes: la fila no crece ni con cuarenta pasos. */
export function puntosALaVista<T>(pasos: readonly T[], maximo = PUNTOS_A_LA_VISTA): { antes: number; puntos: readonly T[] } {
  if (pasos.length <= maximo) return { antes: 0, puntos: pasos };

  // El «+N» ocupa el lugar de un punto.
  const antes = pasos.length - (maximo - 1);

  return { antes, puntos: pasos.slice(antes) };
}

const ICONO_DEL_CIERRE: Record<Cierre['tipo'], IconoDelEstado> = {
  LISTO: 'listo',
  PREGUNTA: 'pregunta',
  POR_APROBAR: 'confirmar',
  POR_CONFIRMAR: 'confirmar',
  PARADO: 'cortado',
  POR_SEGUIR: 'cortado',
  FALLO: 'fallo'
};

/** El ícono de la línea: cómo terminó, si terminó; si no, lo que está haciendo. */
export function iconoDelMomento(ahora: LoQueHaceAhora, cierre: Cierre | null): IconoDelEstado {
  if (cierre) return ICONO_DEL_CIERRE[cierre.tipo];
  if (ahora.tipo === 'herramienta') return iconoDeLaHerramienta(ahora.nombre);

  return ahora.tipo === 'escribiendo' ? 'escribiendo' : 'pensando';
}

const POSE_DEL_ICONO: Record<IconoDelEstado, PoseDeLaMarca> = {
  pensando: 'pensando',
  consultando: 'consultando',
  cambiando: 'cambiando',
  redactando: 'redactando',
  escribiendo: 'redactando',
  pregunta: 'espera',
  confirmar: 'espera',
  listo: 'termino',
  cortado: 'reposo',
  fallo: 'fallo'
};

/** La pose de la marca del encabezado: el mismo momento que la línea, dicho con la forma. */
export const poseDelIcono = (icono: IconoDelEstado): PoseDeLaMarca => POSE_DEL_ICONO[icono];

/** Si el cierre es de «te toca a vos»: el resumen se muestra aunque el agente no haya hecho ningún paso. */
export const leTocaALaDocente = (cierre: Cierre | null): boolean =>
  cierre?.tipo === 'PREGUNTA' || cierre?.tipo === 'POR_APROBAR' || cierre?.tipo === 'POR_CONFIRMAR';
