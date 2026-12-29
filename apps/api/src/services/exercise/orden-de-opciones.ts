/**
 * En qué orden aparecen las opciones de una pregunta.
 *
 * ── Por qué ──────────────────────────────────────────────────────────────────
 *
 * Nada las mezclaba: salían en el orden en que se guardaron, y quien escribe una
 * pregunta —el asistente siempre, una persona casi siempre— pone la correcta
 * primero. Medido el 2026-12-29: 15 de 20 en un curso, 15 de 18 en otro, y en las
 * de varias correctas 166 de 176 tenían todas las correctas arriba. Un alumno que
 * lo nota aprueba sin leer.
 *
 * ── Dónde se mezcla ──────────────────────────────────────────────────────────
 *
 * - Al ENTREGARLE el ejercicio a un alumno (`paraElAlumno`): cada uno ve un orden
 *   propio y siempre el mismo, así recargar la página o revisar lo que entregó no
 *   le mueve las respuestas. Vale para todo lo ya cargado, sin tocar la base: las
 *   respuestas se guardan por id de opción, no por posición.
 * - Al imprimir el curso (`paraImprimir`): una hoja es la misma para todos.
 * - Cuando el asistente GUARDA preguntas nuevas (`alGuardar`): así la docente
 *   también las ve mezcladas en el editor.
 *
 * Verdadero/Falso queda como está: son siempre las mismas dos, y lo que varía es
 * cuál es la correcta.
 */
import { QUESTION_TYPE_IDS } from '@cio/question-types';

type Opcion = { label?: string | null };
type Pregunta = {
  id: number | string;
  questionTypeId: number;
  options?: Opcion[];
  settings?: Record<string, unknown> | null;
};
type Ejercicio = {
  isComplete?: boolean;
  allowMultipleAttempts?: boolean | null;
  questions?: Pregunta[];
  sections?: Array<{ questions?: Pregunta[] }>;
};

const SE_ELIGE: ReadonlySet<number> = new Set([QUESTION_TYPE_IDS.RADIO, QUESTION_TYPE_IDS.CHECKBOX]);

/** «Todas las anteriores», «Ninguna de las opciones es correcta»: sólo tienen sentido al final. */
const VA_AL_FINAL =
  /^(todas|ninguna|ambas|cualquiera)\b.{0,30}\b(anteriores|mencionadas)[.\s]*$|^(todas|ninguna|ambas)\b.{0,25}\b(son|es) (correctas?|incorrectas?|verdaderas?|falsas?)[.\s]*$/i;

/** «A y B», «Sólo a) y c) son correctas»: nombra a las otras por su lugar, y moverlas la vuelve falsa. */
const NOMBRA_LETRAS =
  /^(s[oó]lo |las opciones |opciones )?[(]?[a-f][)]?(\s*(,|y|e|o)\s*[(]?[a-f][)]?)+(\s+(son|es)\b.*)?[.\s]*$/i;

/** Un número de 32 bits a partir de un texto (FNV-1a). */
function semillaDe(texto: string): number {
  let h = 0x811c9dc5;

  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }

  return h >>> 0;
}

/** Azar repetible: con la misma semilla da siempre la misma serie (mulberry32). */
function azarCon(semilla: string): () => number {
  let a = semillaDe(semilla);

  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates, sobre una copia. */
function mezclar<T>(items: readonly T[], azar: () => number): T[] {
  const copia = [...items];

  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }

  return copia;
}

function mezclarOpciones<T extends Opcion>(opciones: readonly T[], azar: () => number): T[] {
  const texto = (opcion: T) => (opcion.label ?? '').trim();

  if (opciones.some((opcion) => NOMBRA_LETRAS.test(texto(opcion)))) return [...opciones];

  return [
    ...mezclar(
      opciones.filter((opcion) => !VA_AL_FINAL.test(texto(opcion))),
      azar
    ),
    ...opciones.filter((opcion) => VA_AL_FINAL.test(texto(opcion)))
  ];
}

/** Los pasos a ordenar, desordenados de verdad: si el azar los deja como estaban, se corren uno. */
function desordenar<T>(pasos: readonly T[], azar: () => number): T[] {
  const mezclados = mezclar(pasos, azar);
  const igual = mezclados.every((paso, i) => paso === pasos[i]);

  return igual && mezclados.length > 1 ? [...mezclados.slice(1), mezclados[0]] : mezclados;
}

function preguntaMezclada<T extends Pregunta>(pregunta: T, semilla: string, puedeContestar: boolean): T {
  const azar = azarCon(`${semilla}:${pregunta.id}`);

  if (SE_ELIGE.has(pregunta.questionTypeId) && pregunta.options?.length) {
    return { ...pregunta, options: mezclarOpciones(pregunta.options, azar) };
  }

  // «Ordenar pasos» le llegaba al alumno YA ordenada. En la revisión no se toca:
  // ahí el orden guardado es la respuesta que se le muestra.
  if (pregunta.questionTypeId === QUESTION_TYPE_IDS.ORDERING && puedeContestar) {
    const items = pregunta.settings?.items;

    return {
      ...pregunta,
      ...(pregunta.options ? { options: desordenar(pregunta.options, azar) } : {}),
      ...(Array.isArray(items) ? { settings: { ...pregunta.settings, items: desordenar(items, azar) } } : {})
    };
  }

  return pregunta;
}

/** El ejercicio con las opciones en el orden de ESTE alumno. */
export function paraElAlumno<T extends Ejercicio>(ejercicio: T, profileId: string): T {
  const puedeContestar = !ejercicio.isComplete || !!ejercicio.allowMultipleAttempts;
  const mezcladas = (preguntas?: Pregunta[]) =>
    preguntas?.map((pregunta) => preguntaMezclada(pregunta, profileId, puedeContestar));

  return {
    ...ejercicio,
    questions: mezcladas(ejercicio.questions),
    sections: ejercicio.sections?.map((seccion) => ({ ...seccion, questions: mezcladas(seccion.questions) }))
  };
}

/** Las opciones para una hoja impresa: mezcladas, y en el mismo orden cada vez que se imprime. */
export function paraImprimir<T extends Opcion>(opciones: readonly T[], preguntaId: number | string): T[] {
  return mezclarOpciones(opciones, azarCon(`hoja:${preguntaId}`));
}

/** Las opciones de una pregunta que está por guardarse. */
export function alGuardar<T extends Opcion>(opciones: readonly T[], questionTypeId: number): T[] {
  return SE_ELIGE.has(questionTypeId) ? mezclarOpciones(opciones, Math.random) : [...opciones];
}
