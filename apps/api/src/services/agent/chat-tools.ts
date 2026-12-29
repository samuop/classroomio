import { tool, type ToolSet } from 'ai';
import type { z } from 'zod';
import { CoursePlanSchema } from '@cio/ai-assistant';
import { AppError } from '@api/utils/errors';
import { getCourseContentItems } from '@cio/db/queries/course/content';
import { getCourseLessonContents } from '@cio/db/queries/lesson/language';
import { getExerciseSectionsByExerciseId } from '@cio/db/queries/exercise';
import { QUESTION_TYPE_IDS as QUESTION_TYPE } from '@cio/question-types';
import {
  bindPlanItem,
  confirmarItemDelPlan,
  enmendarItemDelPlan,
  entregasDelEjercicio,
  getChatConversation,
  guardarReglasDelCurso,
  loQueSeVaConLaLeccion,
  reglasDelCurso,
  retirarReglaDelCurso,
  readPlanRegistry,
  resolvePlanBinding
} from '@cio/db/queries/agent';
import { lasEscribioLaDocente } from '@api/services/agent/plan-vivo';
import { avisoDeReglasDescartadas, reglasQueDijoLaDocente } from '@api/services/agent/reglas-del-plan';
import { listCourseSources } from '@cio/db/queries/agent/chat-document';
import { incrustarTextos, semanticSearchCourse, semanticSearchDocument } from '@api/services/agent/embeddings';
import { IDIOMA } from '@cio/utils/constants';
import { alGuardar } from '@api/services/exercise/orden-de-opciones';
import type { TCourseLandingPageUpdate } from '@cio/utils/validation/course';
import {
  listCourseSections,
  createCourseSection,
  updateCourseSectionService,
  deleteCourseSectionService
} from '@api/services/course/section';
import { createLesson, getLesson, updateLessonService, deleteLessonService } from '@api/services/lesson/lesson';
import { updateLesson as updateLessonQuery } from '@cio/db/queries/lesson';
import { upsertLessonLanguageService } from '@api/services/lesson-language';
import {
  createExercise,
  getExercise,
  createExerciseSectionService,
  updateExerciseService,
  updateExerciseSectionMetadataService,
  deleteExerciseForCourseService
} from '@api/services/exercise/exercise';
import { reorderCourseContent } from '@api/services/course/content';
import {
  convertMarkdownMathToKatex,
  normalizeAgentLessonContent,
  repararDiagrama,
  validateLessonMath,
  validateLessonVisuals,
  validateSvgDiagram
} from '@api/services/agent/lesson-content';
import type { RedisClient } from '@api/utils/redis/redis';
import {
  SIN_VERIFICADOR,
  citasDeLosAvisos,
  fundamentoParaElMismoTexto,
  textoDeLeccion,
  type EstadoDelFundamento,
  type FuenteVista,
  type ResultadoDeFundamento,
  type Verificador
} from '@api/services/agent/grounding';
import {
  redactarTokens,
  textoParaTokens,
  vaAlModelo,
  verificarTokens,
  type HallazgoDeToken,
  type ReferenciasAmpliadas
} from '@api/services/agent/grounding-tokens';
import { palabrasDeLaDocente, textoDelItemDelPlan } from '@api/services/agent/alcance-de-tokens';
import {
  anotarDecisiones,
  aplicarMarcas,
  arrastrarDecisiones,
  prepararParche,
  ubicarEnBloques,
  type BloqueParaMarcar,
  type DecisionDelParche
} from '@api/services/agent/marcas-del-rebote';
import { guardiaDelRebote } from '@api/services/agent/guardia-del-rebote';
import { planillaDeLaFuente } from '@api/services/agent/planilla/planilla-de-la-fuente';
import {
  anotarChequeo,
  crearRegistroDeAvisos,
  revisarTrasEditar,
  tieneAvisosAbiertos,
  type RegistroDeAvisos
} from '@api/services/agent/revision-tras-editar';
import { fuentesParaContrastar } from '@api/services/agent/fuentes-para-contrastar';
import { piezaConContenido, piezaEquivalente, seccionEquivalente } from '@api/services/agent/pieza-existente';
import { buscarEnFuentes, type FuenteParaBuscar } from '@api/services/agent/source-search';
import { claveDeLectura, notaDeRelectura, type LecturaRegistrada } from '@api/services/agent/relecturas';
import {
  extraerEjemplos,
  extraerPasajesSinFuente,
  quitarPasajesMarcados
} from '@api/services/agent/unsupported-passages';
import {
  avisoDeEvidencia,
  verificarEvidencias,
  type LeccionObjetivo
} from '@api/services/agent/evidencia-de-preguntas';
import type { EscritorDeLecciones } from '@api/services/agent/lesson-writer';
import { cuantasPreguntas, type EscritorDePreguntas } from '@api/services/agent/question-writer';
import { avisoDeCobertura, buscarFuente, medirCobertura } from '@api/services/agent/plan-coverage';
import { avisoDeConfirmacion, confirmacionCoincide } from '@api/services/agent/deletion';
import { leerFuente, LINEAS_POR_LECTURA } from '@api/services/agent/source-index';
import {
  decidirSiGenerarImagen,
  generateLessonImage,
  IMAGEN_DEL_BANNER,
  MAX_IMAGES_PER_ROUND
} from '@api/services/agent/image-generation';
import { MAX_REEMPLAZOS_DEL_MISMO_BLOQUE } from '@api/services/agent/bitacora-de-la-ronda';
import { conFilaPorLeccion } from '@api/services/agent/fila-por-leccion';
import {
  crearBorradoEnLote,
  MAX_BORRADOS_SIN_LISTA,
  type AlmacenDeListas
} from '@api/services/agent/borrado-en-lote';
import {
  conAvisoDePresupuesto,
  type PresupuestoDePasos
} from '@api/services/agent/step-budget';
import { buscarEnLeccionesConResto } from '@api/services/agent/lesson-search';
import { frasesFueraDelPlan, ubicarFrases, type FraseUbicada } from '@api/services/agent/ubicar-frases';
import { anotarCambio, anotarEscritura, registroVacio, type RegistroDeRonda } from '@api/services/agent/round-ledger';
import { cambiosDePreguntas, resumenDeAgregadas } from '@api/services/agent/resumen-de-preguntas';
import {
  calcularImpacto,
  proponerCambioConEntregas,
  resumenDelImpacto,
  type CuerpoDePropuesta
} from '@api/services/agent/cambios-con-entregas';
import { getOrgAiImageSettingsService } from '@api/services/organization/ai-images';
import { buildUpdatedQuestions } from '@api/services/agent/question-update';
import { updateCourseLandingPageService } from '@api/services/course/landing-page';
import {
  getCourseGoLiveReadiness,
  LOCKED_FOR_LEARNERS,
  publishCourseWhenReady
} from '@api/services/course/go-live-readiness';
import {
  assertValidUuid,
  verifyExerciseBelongsToCourse,
  verifyLessonBelongsToCourse,
  verifySectionBelongsToCourse,
  type PlanProgress
} from '@api/services/agent/chat-context';
import { conElPlanPendiente } from '@api/services/agent/plan-antes-de-publicar';
import { conCausa } from '@api/services/agent/fallos-del-asistente';
import {
  addQuestionsParam,
  analyzeSourceChangesParam,
  askTemplateQuestionsParam,
  askDiscoveryQuestionsParam,
  confirmChangeAppliedParam,
  updatePlanParam,
  rememberTeacherRuleParam,
  forgetTeacherRuleParam,
  coursePlanParam,
  createExerciseParam,
  createExerciseSectionParam,
  createLessonParam,
  createSectionParam,
  questionSchema,
  writeQuestionsParam,
  deleteExerciseParam,
  deleteLessonParam,
  deleteSectionParam,
  requestBulkDeleteParam,
  editContentParam,
  emptyParam,
  exerciseReadParam,
  fetchDocumentationUrlParam,
  generateImageParam,
  goLiveParam,
  lessonReadParam,
  readLessonsParam,
  readSourceParam,
  inspectSpreadsheetParam,
  reorderContentParam,
  replaceBlockParam,
  updateContentParam,
  updateCourseLandingPageParam,
  updateExerciseParam,
  findStatementsParam,
  searchDocumentParam,
  searchLessonsParam,
  searchWebParam,
  updateExerciseSectionParam,
  updateLessonParam,
  updateQuestionsParam,
  updateSectionParam,
  writeLessonParam
} from '@api/services/agent/agent-tool-schemas';
import { fetchDocumentationUrl } from '@api/services/agent/fetch-url';
import { searchWeb } from '@api/services/agent/web-search';
import {
  asignarIdsDeBloque,
  findLessonBlock,
  listarElementosDePrimerNivel,
  preserveBlockId,
  quitarDiagramasDuplicados,
  replaceLessonBlock,
  summarizeLessonBlocks
} from '@api/services/agent/lesson-blocks';
import { negarPerdidaEstructural, PerdidaEstructural } from '@api/services/agent/conservacion';
import {
  crearResolutorDeManijas,
  describirCurso,
  esUuid,
  manijaDe,
  ManijaDesconocida,
  mapaDelCurso,
  resolverBloque,
  resolverEnMapa
} from '@api/services/agent/manijas';
import { barrerValores, valorDelCambio, type AnalistaDeCambios } from '@api/services/agent/cambios-de-fuente';
import { estadoDelContenido } from '@api/services/agent/plan-de-cambios';
import { guardarAnalisisDeFuente, leerAnalisisDeFuente } from '@cio/db/queries/agent';

function summarizeAgentDebugValue(value: unknown, depth = 0): unknown {
  if (value == null) return value;

  if (typeof value === 'string') {
    return value.length > 200 ? `${value.slice(0, 200)}… (${value.length} chars)` : value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    if (depth >= 2) {
      return `[Array(${value.length})]`;
    }

    return {
      count: value.length,
      items: value.slice(0, 3).map((item) => summarizeAgentDebugValue(item, depth + 1))
    };
  }

  if (typeof value === 'object') {
    if (depth >= 2) {
      return '[Object]';
    }

    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nestedValue]) => [
        key,
        summarizeAgentDebugValue(nestedValue, depth + 1)
      ])
    );
  }

  return String(value);
}

/**
 * Tope de texto que devuelve una sola lectura de lecciones (`read_lessons`).
 *
 * Vivía en `exercise-reading.ts`, que se borró con la compuerta de «leer antes
 * de preguntar»: leer ya no es lo que habilita a preguntar —eso lo decide la
 * evidencia de cada pregunta, ver `evidencia-de-preguntas.ts`— pero leer varias
 * lecciones de una sigue siendo útil y sigue necesitando un techo.
 */
const MAX_LECTURA_LECCIONES_CHARS = 60_000;

/** Attribute-safe text for the one element the agent is handed pre-built. */
function escapeHtmlAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * El cuerpo que esta lección tiene guardado AHORA, o vacío.
 *
 * Sin `catch`, a propósito. Tenía uno que devolvía vacío ante cualquier falla,
 * y con `antes` vacío la guardia de conservación no hace nada: una caída
 * pasajera de la base apagaba la guardia en silencio y la escritura de cuerpo
 * entero seguía adelante contra el mismo Postgres que acababa de fallar. Es el
 * mismo «falla abierto y mudo» que se le sacó al juez de fundamento. Si la
 * lectura se cae, la herramienta falla fuerte y no se guarda nada.
 *
 * Y se relee de la base en cada escritura, en vez de usar lo que la
 * herramienta leyó al empezar: en el rebote del escritor lo que hay que
 * conservar es la PRIMERA versión recién guardada, no la de antes del escritor
 * (ver el test del rebote en `conservacion-al-escribir.test.ts`).
 */
async function contenidoGuardado(lessonId: string): Promise<string> {
  const actual = (await getLesson(lessonId)) as {
    lessonLanguages?: Array<{ locale: string; content: string | null }>;
  } | null;

  return actual?.lessonLanguages?.find((ll) => ll.locale === IDIOMA)?.content ?? '';
}

/**
 * Una lección vieja se vuelve direccionable al LEERLA.
 *
 * ── Por qué hace falta ───────────────────────────────────────────────────────
 *
 * Los ids se estampan al ESCRIBIR, así que toda lección anterior a ese deploy
 * —y todo `<svg>` anterior a que el svg entrara en `TIPOS_CON_ID`— sigue sin
 * id hasta que alguien la reescriba. Y ahí se cierra el círculo que se midió el
 * 2026-09-22: el diagrama no aparece en la lista de bloques, la orden de
 * trabajo no lo puede nombrar, el riel contra «un diagrama al lado del otro»
 * manda a «replace it by its own id from the blocks list», y esa lista no lo
 * tiene. El modelo queda sin una sola jugada legal.
 *
 * Se GUARDA, no sólo se devuelve: un id que no está en la base no sirve para
 * `replace_lesson_block`, que empalma sobre el contenido guardado. Es
 * idempotente (una segunda lectura no cambia un byte) y no toca nada más del
 * HTML. Y no cuenta como una edición del docente: el hash de la línea de base
 * ignora los `data-block-id` justamente por esto — ver `hashDeContenido` en
 * `plan-de-cambios.ts`.
 */
async function asegurarIdsDeBloque(lessonId: string, contenido: string): Promise<string> {
  const conIds = asignarIdsDeBloque(contenido);

  if (conIds === contenido) return contenido;

  try {
    await upsertLessonLanguageService(lessonId, { locale: IDIOMA, content: conIds });
  } catch (error) {
    // Una LECTURA no puede fallar porque el estampado no se pudo guardar. Y se
    // devuelve el contenido viejo a propósito: entregar ids que no están en la
    // base sería peor que no entregar ninguno — el empalme por id no los
    // encontraría y el modelo no tendría cómo saber por qué.
    console.error(`[lesson-blocks] no se pudieron guardar los ids de «${lessonId}»:`, error);

    return contenido;
  }

  console.info(`[lesson-blocks] ids de bloque estampados al leer «${lessonId}»`);

  return conIds;
}

/**
 * Un cuerpo de lección tal como se guarda.
 *
 * Los ids de bloque los pone el servidor, no el editor. Se estampan ACÁ, sobre
 * el contenido ya normalizado y antes de guardar, así que toda lección que el
 * asistente escribe nace direccionable. Antes los ponía sólo TipTap cuando el
 * docente abría y guardaba, y hasta que eso pasara `replace_lesson_block` —el
 * único camino que cambia un dato sin reescribir la lección entera— no existía
 * para esa lección. Ver `lesson-blocks.ts`.
 *
 * La deduplicación de diagramas va antes de los ids: un diagrama que se va no
 * tiene por qué gastar un nombre.
 *
 * Aparte de `writeLessonBody` porque la guardia del rebote tiene que comparar
 * la corrección del escritor tal como se GUARDARÍA, no como llegó: si no, una
 * diferencia de normalización se leería como un cambio de texto.
 */
function normalizarCuerpo(content: string, lessonTitle: string): string {
  return asignarIdsDeBloque(
    quitarDiagramasDuplicados(normalizeAgentLessonContent(content, lessonTitle), lessonTitle)
  );
}

/**
 * Los nombres, números y citas de una lección que no están en sus fuentes.
 *
 * En dos pasadas, y la segunda sólo si hace falta. La primera contra las
 * fuentes que se pasan. Lo que quede se vuelve a buscar en el alcance ampliado
 * —el pedido de la docente, el ítem del plan, las otras fuentes del curso—, y
 * lo que aparece ahí sigue en la lista, con su rótulo, pero ya no vuelve al
 * modelo (ver `RespaldoAmpliado` en `grounding-tokens.ts`, donde está lo que se
 * midió). Una lección limpia no paga ni la lectura de la conversación ni la de
 * las fuentes del curso.
 *
 * La lección entera (con lo marcado) viaja también, sólo para saber qué
 * palabras escribe en minúscula; los candidatos salen del texto sin lo marcado,
 * que ya está declarado.
 */
async function tokensDeLaLeccion(params: {
  html: string;
  fuentes: FuenteVista[];
  cargarAmpliacion?: () => Promise<ReferenciasAmpliadas>;
  /** Lo que el escritor decidió en el parche, para que el informe lo diga. */
  parche?: { decisiones: DecisionDelParche[]; bloques: BloqueParaMarcar[] };
}): Promise<HallazgoDeToken[]> {
  if (params.fuentes.length === 0) return [];

  const texto = textoParaTokens(quitarPasajesMarcados(params.html));
  const textoCompleto = textoParaTokens(params.html);
  let hallazgos = verificarTokens({ texto, textoCompleto, fuentes: params.fuentes });

  if (hallazgos.length > 0 && params.cargarAmpliacion) {
    const ampliacion = await params.cargarAmpliacion().catch((error: unknown) => {
      // Sin el alcance ampliado el chequeo sigue siendo el de antes: más
      // estricto, nunca más blando.
      console.error('[fundamento] no se pudo cargar el alcance ampliado de los datos:', error);
      return undefined;
    });

    if (ampliacion) hallazgos = verificarTokens({ texto, textoCompleto, fuentes: params.fuentes, ampliacion });
  }

  const ubicados = ubicarEnBloques(params.html, hallazgos);

  return params.parche ? anotarDecisiones(ubicados, params.parche.decisiones, params.parche.bloques) : ubicados;
}

/**
 * Normalize, save and check one lesson body — the single path for it.
 *
 * Shared by `update_lesson_content` and by `create_lesson` when it is handed a
 * body, so the one-call shape cannot drift from the two-call one: same
 * normalization, same diagram checks, same formula conversion.
 */
async function writeLessonBody(params: {
  lessonId: string;
  lessonTitle: string;
  content: string;
  /** Sólo una construcción completa pide una ilustración — ver `buildAgentTools`. */
  isBuilding?: boolean;
  /** El chequeo de fundamento, si esta ronda lo tiene. Ver `grounding.ts`. */
  verificarFundamento?: Verificador;
  /** Lo que tuvo delante quien escribió, si se sabe: se contrasta contra eso. */
  fuentesDeLaLeccion?: FuenteVista[];
  /**
   * Las fuentes del curso, para contrastar cuando nadie declaró con cuáles se
   * escribió. Se llama sólo si hace falta — ver `fuentes-para-contrastar.ts`.
   */
  cargarFuentesDelCurso?: () => Promise<FuenteVista[]>;
  /**
   * Dónde más buscar los datos que no están en las fuentes: el pedido de la
   * docente, el ítem del plan, el resto del curso. Ver `tokensDeLaLeccion`.
   */
  cargarAmpliacion?: () => Promise<ReferenciasAmpliadas>;
  /**
   * El resultado del juez para una versión con el MISMO texto que ésta: se
   * reusa y no se lo vuelve a llamar. Ver `fundamentoParaElMismoTexto`.
   */
  fundamentoPrevio?: ResultadoDeFundamento;
  /** Lo que el escritor decidió en el parche, para que el informe lo diga. */
  parche?: { decisiones: DecisionDelParche[]; bloques: BloqueParaMarcar[] };
  /** Lo que el escritor avisó que no pudo cubrir, si avisó algo. */
  notaDelEscritor?: string;
  /** Dónde anotar que esta lección cambió. Ver `round-ledger.ts`. */
  registro?: RegistroDeRonda;
  /** Dónde queda anotado que esta lección quedó con avisos. Ver `revision-tras-editar.ts`. */
  avisosDeFundamento?: RegistroDeAvisos;
}): Promise<{
  normalizedContent: string;
  /** Si pisó un texto que la lección ya tenía. */
  reemplazo: boolean;
  svgWarnings: string[];
  mathWarnings: string[];
  visualWarnings: string[];
  groundingWarnings: string[];
  /** Si el chequeo de fundamento corrió, y si no, por qué. Ver `grounding.ts`. */
  groundingStatus: EstadoDelFundamento;
  groundingReason?: string;
  /** Nombres y números que no están en ningún lado y que nadie marcó, como los lee el modelo. */
  unsupportedTokens: string[];
  /** El resultado del juez entero: el rebote lo necesita para la guardia y para reusarlo. */
  fundamento: ResultadoDeFundamento;
  /** Todos los hallazgos de datos, con su alcance y su bloque: los del informe. */
  tokenWarnings: HallazgoDeToken[];
}> {
  const normalizedContent = normalizarCuerpo(params.content, params.lessonTitle);
  const antes = await contenidoGuardado(params.lessonId);

  /**
   * La guardia de conservación, en el ÚNICO punto que guarda un cuerpo entero.
   *
   * Acá y no en cada herramienta: los caminos que escriben una lección completa
   * son cuatro y van creciendo, y el riel que existía sólo cubría los dos
   * quirúrgicos. Ver `conservacion.ts` para lo que se midió.
   */
  negarPerdidaEstructural({
    alcance: 'lesson',
    antes,
    despues: normalizedContent,
    // Una escritura de cuerpo entero nunca es un borrado declarado: para vaciar
    // una lección está `delete_lesson`, y para sacar un bloque, un reemplazo
    // vacío por su id.
    esBorrado: false
  });

  await upsertLessonLanguageService(params.lessonId, { locale: IDIOMA, content: normalizedContent });

  const reemplazo = textoDeLeccion(antes).length > 0;

  // Anotado DESPUÉS de guardar, nunca antes: el registro dice lo que pasó, no
  // lo que se intentó. Si el guardado falla, esto no se ejecuta y la ronda no
  // reclama un cambio que no existe.
  if (params.registro) {
    anotarEscritura(params.registro, { id: params.lessonId, title: params.lessonTitle }, reemplazo);
  }

  // El chequeo de fundamento sale a la red, así que arranca ANTES de las
  // comprobaciones locales y se espera al final: los avisos de SVG y de fórmulas
  // son puro cómputo y no tienen por qué hacer cola detrás de una llamada al
  // proveedor.
  // El fundamento NO depende de la fase, y esa fue la falla.
  //
  // Estaba atado a `isBuilding`, que es verdadero sólo cuando hay un plan
  // aprobado en los mensajes del chat. Así que pedir "completá la sección 2" en
  // una conversación nueva escribía sin ningún chequeo. Medido en producción el
  // 2026-09-12: tres lecciones, 31.600 caracteres y un examen de 7 preguntas,
  // todo sobre una estructura inventada, sin que nada lo mirara.
  //
  // Lo que decide si hay que verificar es lo que se está haciendo —guardar el
  // cuerpo entero de una lección— y no en qué modo está la conversación. Por
  // eso vive acá: los tres caminos que escriben una lección completa pasan por
  // esta función. Los retoques quirúrgicos (`edit_lesson_content`,
  // `replace_lesson_block`) no pasan, y está bien: son de una frase, con el
  // docente mirando.
  //
  // Con `fundamentoPrevio` no se sale a la red: el texto es el mismo que ya se
  // juzgó y sólo cambiaron marcas. Ver `fundamentoParaElMismoTexto`.
  const fundamento: Promise<ResultadoDeFundamento> = params.fundamentoPrevio
    ? Promise.resolve(fundamentoParaElMismoTexto(params.fundamentoPrevio, normalizedContent))
    : params.verificarFundamento
    ? params
        .verificarFundamento({
          lessonTitle: params.lessonTitle,
          contenido: normalizedContent,
          soloFuentes: params.fuentesDeLaLeccion
        })
        // El verificador ya atrapa lo suyo, pero la garantía no puede depender
        // de eso: una excepción que se escape acá tumbaría la herramienta
        // DESPUÉS de haber guardado la lección, y el resultado se perdería.
        .catch((error) => {
          const motivo = error instanceof Error ? error.message : String(error);

          console.error(`[grounding] no corrió para «${params.lessonTitle}»: ${motivo}`);

          return { avisos: [], estado: 'failed' as const, motivo };
        })
    : Promise.resolve(SIN_VERIFICADOR);

  // Problems the prompt forbids but nothing used to catch (labels below the
  // readable size, rows stacked on top of each other, formulas KaTeX will never
  // reach). Reported rather than repaired:
  // fixing an overlap means moving a label, which needs to know what the diagram
  // is saying. Handing the warning back lets the model correct its own work
  // instead of shipping it broken.
  const svgWarnings = validateSvgDiagram(normalizedContent);

  /**
   * La mitad determinista del fundamento: los datos que se buscan, no se opinan.
   *
   * No sale a la red y no puede fallar la escritura. Va al informe del docente
   * y, desde que el escritor puede declarar un ejemplo, también de vuelta al
   * modelo como compuerta — el porqué del cambio está en `grounding-tokens.ts`.
   *
   * Lo que el escritor marcó se saca ANTES de contar: un ejemplo declarado como
   * inventado ya no es un dato sin respaldo, y seguir contándolo convertiría la
   * marca en un gesto sin efecto.
   *
   * Corre también cuando nadie declaró con qué fuentes se escribió. Antes no:
   * sólo `write_lesson` las pasaba, así que una lección reescrita desde el chat
   * se guardaba con `sources: []` y cero avisos, y el informe se leía como
   * limpio sin que el chequeo hubiera corrido. Ver `fuentes-para-contrastar.ts`.
   */
  const contraste = await fuentesParaContrastar({
    deLaLeccion: params.fuentesDeLaLeccion,
    cargarDelCurso: params.cargarFuentesDelCurso
  });
  const tokenWarnings = await tokensDeLaLeccion({
    html: normalizedContent,
    fuentes: contraste.fuentes,
    cargarAmpliacion: params.cargarAmpliacion,
    parche: params.parche
  });

  /**
   * Lo que el escritor marcó como propio: pasajes que el material no sostiene y
   * ejemplos que inventó a propósito.
   *
   * No es un chequeo: es su declaración, y se guarda tal cual, cada una en su
   * lista. Corre siempre —haya fuentes o no— porque el marcador también sirve en
   * una lección escrita desde conocimiento general, donde lo que hay que marcar
   * es cualquier cosa que suene a política de ESTA empresa.
   *
   * Y no vuelve al modelo como aviso: contarle lo que él mismo acaba de
   * declarar es ruido, y encima lo entrenaría a marcar menos.
   */
  const pasajesSinFuente = extraerPasajesSinFuente(normalizedContent);
  const ejemplos = extraerEjemplos(normalizedContent);

  const chequeo = await fundamento;
  const groundingWarnings = chequeo.avisos;

  /**
   * Queda anotado para que una edición posterior pueda volver a mirar.
   *
   * Se anota con avisos o sin ellos —una lección reescrita limpia se desmarca y
   * la próxima edición no paga un rechequeo que no hace falta—, pero SÓLO si el
   * chequeo corrió. Desmarcar porque el proveedor se cayó sería dar por
   * resuelto un aviso que nadie volvió a mirar.
   */
  if (params.avisosDeFundamento && chequeo.estado === 'ok') {
    anotarChequeo(params.avisosDeFundamento, params.lessonId, {
      avisos: groundingWarnings,
      soloFuentes: params.fuentesDeLaLeccion
    });
  }

  /**
   * Queda escrito de qué está hecha la lección.
   *
   * Todo esto ya se sabía acá y se devolvía al modelo, que lo contaba en prosa
   * en el chat — prosa que se va hacia arriba y desaparece. El docente abría la
   * lección y no tenía forma de distinguir el párrafo que salió de un documento
   * del que es relleno plausible: los dos se leen con la misma autoridad.
   *
   * Se guarda en la lección, al lado del contenido que describe, y nunca falla
   * el guardado: si esto se cae, la lección igual se escribió.
   */
  await updateLessonQuery(params.lessonId, {
    buildReport: {
      builtAt: new Date().toISOString(),
      sources: (params.fuentesDeLaLeccion ?? []).map((f) => f.fileName),
      // Contra qué se buscaron los datos: las fuentes de la lección, todas las
      // del curso (nadie declaró cuáles), o ninguna. Sin esto, «0 avisos» no
      // distingue «limpia» de «no se contrastó».
      checkedAgainst: contraste.alcance,
      groundingWarnings,
      // Si el juez CORRIÓ. Sin esto, una caída del proveedor y una lección
      // impecable quedaban escritas igual —`groundingWarnings: []`— y el
      // informe del docente decía «limpia» sobre algo que nadie miró.
      groundingStatus: chequeo.estado,
      ...(chequeo.motivo ? { groundingReason: chequeo.motivo } : {}),
      diagramWarnings: svgWarnings,
      tokenWarnings,
      unsupportedPassages: pasajesSinFuente,
      examples: ejemplos,
      ...(params.notaDelEscritor ? { writerNote: params.notaDelEscritor } : {})
    }
  }).catch((error) => console.error('[lesson] no se pudo guardar el informe de la lección:', error));

  return {
    normalizedContent,
    reemplazo,
    svgWarnings,
    mathWarnings: validateLessonMath(normalizedContent),
    // Sólo durante una construcción: un docente que edita una lección a mano
    // puede querer exactamente el párrafo que pidió y nada más.
    visualWarnings: params.isBuilding ? validateLessonVisuals(normalizedContent) : [],
    groundingWarnings,
    groundingStatus: chequeo.estado,
    ...(chequeo.motivo ? { groundingReason: chequeo.motivo } : {}),
    // Sólo cuando hubo contra qué contrastar. Sin fuentes el chequeo no corrió,
    // y devolver una lista vacía se leería como «limpia», que es otra cosa.
    unsupportedTokens: contraste.alcance !== 'none' ? redactarTokens(tokenWarnings) : [],
    fundamento: chequeo,
    tokenWarnings
  };
}

/**
 * Lo que se le dice al constructor de los datos que quedaron sin respaldo
 * después de `write_lesson`.
 *
 * Decía «Fix that now with edit_lesson_content», y en el mismo mensaje «Mark
 * each one… with replace_lesson_block». Medido el 2026-09-29: el constructor
 * siguió la primera, armó un fragmento que cruzaba un `<strong>`, la llamada
 * falló, y después borró con la otra las viñetas de dos teclas que eran
 * ciertas. No tenía el material delante: lo seguro para él era borrar.
 *
 * Cuando esto se dice, el escritor —que sí tenía el material— ya decidió sobre
 * cada dato en el parche. Lo que queda no es una orden: es una lista para la
 * docente, y el constructor no tiene nada que hacer con ella.
 */
const NOTA_DATOS_PARA_LA_DOCENTE =
  'Some names or numbers could not be matched to the sources; they are listed in the lesson report for the teacher to review. Do not edit the lesson for this — move on.';

/**
 * Lo que tiene que saber quien acaba de pisar una lección que ya estaba escrita.
 *
 * En producción (2026-12-18) el asistente reescribió cinco lecciones para poder
 * armar un cuestionario, y en la respuesta sólo contó las diez preguntas. Si aun
 * así no lo dice, lo dice el panel: ver `reescriturasSinDecir`.
 */
function avisoDeReemplazo(reemplazo: boolean): Record<string, unknown> {
  if (!reemplazo) return {};

  return {
    replacedExistingContent: true,
    tellTheTeacher:
      'This lesson already had content and you have just REPLACED all of it. Say so in your reply, naming the ' +
      'lesson, even if the teacher asked for something else.'
  };
}

/** The `note` that goes with whatever came back broken, or nothing. */
function contentWarningFields(warnings: {
  svgWarnings: string[];
  mathWarnings: string[];
  visualWarnings?: string[];
  groundingWarnings?: string[];
  unsupportedTokens?: string[];
  /** Si el juez de fundamento corrió. Ver `grounding.ts`. */
  groundingStatus?: EstadoDelFundamento;
  groundingReason?: string;
  /**
   * Qué camino escribió: una lección entera (`write_lesson`,
   * `update_lesson_content`) o un pedazo (`replace_lesson_block`,
   * `edit_lesson_content`). Cambia la salida que se le da al modelo cuando el
   * juez no corrió. Ver `avisoDelJuezCaido`.
   */
  camino?: 'lesson' | 'block';
  /**
   * Los datos sin respaldo ya pasaron por el parche del escritor: lo que queda
   * es para la docente y no una orden. Ver `NOTA_DATOS_PARA_LA_DOCENTE`.
   */
  datosSoloAlInforme?: boolean;
}) {
  const visualWarnings = warnings.visualWarnings ?? [];
  const groundingWarnings = warnings.groundingWarnings ?? [];
  const unsupportedTokens = warnings.unsupportedTokens ?? [];
  const datosAlInforme = warnings.datosSoloAlInforme === true && unsupportedTokens.length > 0;
  const datosComoOrden = warnings.datosSoloAlInforme !== true && unsupportedTokens.length > 0;
  const notes: string[] = [];

  /**
   * El juez se cayó: hay que DECIRLO, no devolver silencio.
   *
   * Silencio acá se leía como «salió limpia», que es lo contrario de lo que
   * pasó: el `catch` devolvía `[]` igual que una lección impecable. Se dice
   * como una nota más —no cortando las otras—, porque una lección puede a la
   * vez no estar verificada y tener un diagrama ilegible.
   *
   * Y la salida depende del camino. Decía «retry write_lesson later» también
   * después de un `replace_lesson_block`, y bajo una orden de EDICIÓN eso
   * manda al modelo contra `negarReescrituraBajoOrden` («A full rewrite is not
   * allowed here»): una instrucción que la herramienta de al lado contradice,
   * y pasos gastados en averiguarlo. Tras una edición por bloque no hay nada
   * que reescribir: la edición quedó guardada y lo que falta es decirlo.
   */
  //
  // Y tras una lección entera tampoco: decía «retry write_lesson later», y la
  // lección YA está guardada. Reintentar es pagar otra vez escritor y juez para
  // reemplazar una lección que no tiene nada malo que se sepa — y si el juez se
  // cortó por tiempo, lo más probable es que se vuelva a cortar.
  const juezSeCayo = warnings.groundingStatus === 'failed';
  const avisoDelJuezCaido = !juezSeCayo
    ? ''
    : warnings.camino === 'block'
      ? ` The source recheck of this lesson did NOT run (reason: ${warnings.groundingReason ?? 'unknown'}). ` +
        'Your edit is saved; the lesson stays unverified and any earlier source warning on it stays open. ' +
        'Tell the teacher. Do not rewrite the lesson for this.'
      : ` The source check did NOT run for this lesson (reason: ${warnings.groundingReason ?? 'unknown'}). ` +
        'The lesson IS saved; it just stays unverified. Tell the teacher. Do not rewrite it for this.';

  /**
   * «No corrió a propósito» también viaja CON su motivo.
   *
   * Un `groundingStatus: 'skipped'` pelado no dice si la lección era corta, si
   * el curso no tiene fuentes o si el chequeo está apagado en esta ronda — y
   * con el chequeo apagado lo lleva TODA escritura, así que sin motivo el modelo
   * no tiene cómo distinguirlo de algo que tiene que atender.
   */
  const estadoDelJuez =
    warnings.groundingStatus && warnings.groundingStatus !== 'ok'
      ? {
          groundingStatus: warnings.groundingStatus,
          ...(warnings.groundingReason ? { groundingReason: warnings.groundingReason } : {})
        }
      : {};

  // El fundamento va primero a propósito. Los otros tres avisos son sobre cómo
  // se ve la lección; éste es sobre si lo que dice es cierto, y si hay que
  // elegir uno solo para atender, es ése.
  if (groundingWarnings.length > 0) notes.push('parts of it are not supported by the sources');
  if (datosComoOrden) notes.push('some names or numbers in it are in none of the sources and not marked');
  if (warnings.svgWarnings.length > 0) notes.push('the diagram(s) above will not render legibly');
  if (warnings.mathWarnings.length > 0) notes.push('the formula(s) above will not render as maths');
  if (visualWarnings.length > 0) notes.push('it has no diagram and no picture');

  // Los datos que ya decidió el escritor no son un arreglo pendiente: viajan
  // como cuenta, con la nota que dice que no hay nada que hacer.
  const datosParaLaDocente = datosAlInforme ? { tokensListedForTeacher: unsupportedTokens.length } : {};

  if (notes.length === 0) {
    // Nada que arreglar, pero el estado del juez igual viaja: «sin avisos» y
    // «no se miró» no pueden llegar iguales.
    const nota = [avisoDelJuezCaido.trim(), datosAlInforme ? NOTA_DATOS_PARA_LA_DOCENTE : '']
      .filter(Boolean)
      .join(' ');

    return nota ? { ...estadoDelJuez, ...datosParaLaDocente, note: nota } : estadoDelJuez;
  }

  /**
   * UNA herramienta para arreglar, y es la de por bloque.
   *
   * Decía «Fix that now with edit_lesson_content», que es la de repuesto: exige
   * copiar el HTML textual y falla con cualquier etiqueta de por medio. Los
   * datos sin respaldo tienen su propia frase y no entran acá.
   */
  const hayQueArreglar =
    groundingWarnings.length > 0 ||
    warnings.svgWarnings.length > 0 ||
    warnings.mathWarnings.length > 0 ||
    visualWarnings.length > 0;

  return {
    ...(groundingWarnings.length > 0 ? { groundingWarnings } : {}),
    ...(datosComoOrden ? { unsupportedTokens } : {}),
    ...datosParaLaDocente,
    ...(warnings.svgWarnings.length > 0 ? { svgWarnings: warnings.svgWarnings } : {}),
    ...(warnings.mathWarnings.length > 0 ? { mathWarnings: warnings.mathWarnings } : {}),
    ...(visualWarnings.length > 0 ? { visualWarnings } : {}),
    // Viaja siempre que no sea `ok`: «no corrió» es información, y callarla es
    // lo que hacía que una caída del proveedor se leyera como una lección
    // verificada.
    ...estadoDelJuez,
    note:
      `The lesson was saved, but ${notes.join(', and ')}.${avisoDelJuezCaido}` +
      (hayQueArreglar
        ? ` Fix that now with replace_lesson_block on the block concerned (take its blockId from get_lesson_content; a diagram has its own) before moving on${groundingWarnings.length > 0 ? ', starting with the grounding warnings' : ''}.`
        : '') +
      // La salida correcta para un dato no es la misma que para lo demás. Tras
      // una edición por bloque quien escribió el bloque es el constructor, y
      // sabe si el número es de un ejemplo suyo: se le dice cómo marcarlo. Lo
      // que NO se le dice es «borralo si está mal», que él no puede verificar:
      // medido el 2026-09-29, así borró dos teclas ciertas. Un dato correcto se
      // queda como está y va al informe.
      (datosComoOrden
        ? ' For the names/numbers (each comes with its block): if one belongs to an example you made up, mark that block data-ejemplo with replace_lesson_block — same text, only the attribute added; if it states something about this organisation that no source says, mark it data-sin-fuente. If it is correct general knowledge of the subject, leave it exactly as it is: it stays listed in the lesson report for the teacher. Never delete or reword a correct fact for this, never rewrite the lesson, and do not invent a source for it.'
        : '') +
      (datosAlInforme ? ` ${NOTA_DATOS_PARA_LA_DOCENTE}` : '')
  };
}

/**
 * Lo que se le agrega al brief para que el escritor corrija lo que el JUEZ
 * encontró, sin rehacer la lección.
 *
 * Sólo afirmaciones: los nombres y números sin respaldo ya no pasan por acá
 * sino por el parche (`marcas-del-rebote.ts`), que no puede tocar el texto. Lo
 * medido de la versión anterior —una consigna que para un dato cierto sólo
 * ofrecía «sacalo o copiá lo que dice el material»— fue que el escritor borró
 * las pestañas de la cinta, las teclas y el pedido de la docente, y pasó cifras
 * al formato de la fuente.
 *
 * «Keep everything else identical» ya estaba y no alcanzó: ahora lo comprueba
 * `guardiaDelRebote`, y la consigna lo dice para que el escritor lo sepa.
 */
function briefDelRebote(chequeo: ResultadoDeFundamento): string {
  const lista =
    chequeo.afirmaciones && chequeo.afirmaciones.length > 0
      ? chequeo.afirmaciones.map((afirmacion) => `- "${afirmacion.cita}" — ${afirmacion.porque}`).join('\n')
      : chequeo.avisos.map((aviso) => `- ${aviso}`).join('\n');

  return [
    'IMPORTANT — the server checked what you just wrote against your source material and found claims it does not support. Fix ONLY these:',
    lista,
    'For each one: rewrite that sentence so it says only what the material supports (or, when the note says what is actually true, correct it to that), mark it with data-sin-fuente saying what the material lacks, or delete it.',
    "Everything else stays EXACTLY as you wrote it: every other block word for word — the same names, the same numbers written the same way, the same marks, diagrams and images. A name or number inside those sentences that is correct general knowledge of the subject, or that comes from the teacher's request, stays exactly as it is. The server compares both versions and discards yours if anything outside those sentences changed.",
    'Return the WHOLE lesson again. This is a correction, not a rewrite.'
  ].join('\n\n');
}

/** Hasta dónde se recorta el motivo de un rebote: entra en una línea de log y en el informe. */
const MAX_MOTIVO_DE_REBOTE = 300;

function recortarMotivo(texto: string): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();

  return limpio.length > MAX_MOTIVO_DE_REBOTE ? `${limpio.slice(0, MAX_MOTIVO_DE_REBOTE)}…` : limpio;
}

/**
 * Elementos que no pueden ser el envoltorio de un bloque suelto.
 *
 * Medido en la misma ronda: el modelo reemplazó un `<ul>` por un `<li>` suelto
 * y el servidor lo guardó. HTML inválido que el editor del dashboard no puede
 * volver a abrir — y no da ningún error en ningún lado.
 */
const NO_SON_BLOQUES = new Set(['li', 'td', 'th', 'tr', 'tbody', 'thead', 'tfoot', 'option']);

/**
 * Nadie agrega un diagrama al lado de otro.
 *
 * ── Qué se midió ─────────────────────────────────────────────────────────────
 *
 * Producción, 2026-09-22. El diagrama no tenía id, el modelo quería corregir un
 * valor de adentro, y lo que hizo fue reemplazar el PÁRRAFO anterior por
 * «párrafo + svg nuevo». El servidor conserva el id del párrafo y deja el svg
 * nuevo al lado; el viejo sigue ahí con el valor viejo, así que el aviso vuelve
 * y el modelo lo repite: 8 y 9 copias seguidas en dos lecciones.
 *
 * El id en el `<svg>` saca el motivo; esto saca la jugada. Y se hace acá —antes
 * de guardar— porque después no hay forma de saber cuál de los dos diagramas
 * era el bueno.
 */
function contarDiagramas(html: string): number {
  return (html.match(/<svg\b/gi) ?? []).length;
}

function negarDiagramaAlLado(params: {
  contenido: string;
  bloque: { html: string; end: number };
  reemplazo: string;
}): void {
  /**
   * Lo que se niega es AGREGAR un diagrama, no traer uno.
   *
   * Preguntaba si el reemplazo trae un `<svg>` y si el bloque viejo EMPIEZA con
   * uno. Con eso, un bloque que ya contenía un diagrama adentro —un `<div>` o
   * un `<figure>` con su `<svg>`, que no «empieza con svg»— no podía volver a
   * guardarse nunca: mandarlo entero se negaba acá («your replacement adds
   * another one next to it», y no agregó nada) y mandarlo sin el svg se negaba
   * en la guardia de conservación («drops 1 diagram»). Las dos guardias
   * negándose entre sí dejan el bloque sin una sola jugada legal.
   *
   * Contar es el criterio correcto: sólo molesta el reemplazo que trae MÁS
   * diagramas de los que el bloque tenía, que es la jugada medida (párrafo →
   * «párrafo + svg») y la única que duplica.
   */
  if (contarDiagramas(params.reemplazo) <= contarDiagramas(params.bloque.html)) return;

  const siguiente = listarElementosDePrimerNivel(params.contenido).find(
    (elemento) => elemento.start >= params.bloque.end
  );

  if (!siguiente || siguiente.tagName.toLowerCase() !== 'svg') return;

  const id = siguiente.openTag.match(/\bdata-block-id\s*=\s*["']([^"']+)["']/i)?.[1];

  throw new Error(
    `This block is followed by a diagram${id ? ` (block ${id})` : ''}, and your replacement adds another one next to it. ` +
      `To change that diagram, replace it by its own id${id ? ` (replace_lesson_block with blockId "${id}")` : ' from the blocks list of get_lesson_content'} ` +
      'and send only the new <svg>. Never add a second diagram beside the one you meant to fix.'
  );
}

function negarBloqueSuelto(html: string): void {
  const externo = html.trim().match(/^<([a-z][a-z0-9]*)\b/i)?.[1]?.toLowerCase();

  if (!externo || !NO_SON_BLOQUES.has(externo)) return;

  throw new Error(
    `The replacement must be a standalone block: wrap the <${externo}> in <ul> or <ol> (a table row in <table>).`
  );
}

/** Dos preguntas son la misma cuando dicen lo mismo: es lo único comparable entre dos tandas. */
function claveDePregunta(pregunta: { question: string }): string {
  return pregunta.question.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Lo que se le devuelve al escritor de preguntas cuando omitió las opciones. */
function notaDeOpciones(sinOpciones: ReadonlyArray<{ question: string }>): string {
  return (
    `IMPORTANT — the server refused ${sinOpciones.length} of the questions you just wrote: they came back ` +
    `without options, and a question with no options is one the learner cannot answer.\n` +
    sinOpciones.map((pregunta) => `- ${pregunta.question}`).join('\n') +
    '\n\nWrite those questions again, WITH their options. A RADIO question needs at least two options with ' +
    'exactly one marked correct; a CHECKBOX needs at least two with at least one marked correct; a TRUE_FALSE ' +
    'needs exactly two options (the course language\'s words for True and False) with exactly one marked ' +
    'correct. Every question still quotes, in `evidence`, a sentence of the lessons copied verbatim.'
  );
}

/**
 * La respuesta de una numérica, del campo plano del escritor a `settings`.
 *
 * ── Por qué el servidor traduce en vez de pedir la forma final ──────────────
 *
 * `settings` es un mapa libre y el escritor lo dejaba vacío: medido el
 * 2026-09-22, 5 numéricas escritas y 5 descartadas por no traer
 * `settings.correctValue`, todas con su evidencia impecable. Un campo con
 * nombre y tipo (`numericAnswer`) sí se completa — ver `camposDelEscritor` en
 * `question-writer.ts`—, y la traducción a la forma que la base espera es un
 * renglón que el servidor puede hacer sin equivocarse nunca.
 *
 * Lo que el escritor haya puesto en `settings` gana: si acertó la forma final,
 * no se le pisa.
 */
function conRespuestaNumerica<T extends { questionTypeId: number; settings?: Record<string, unknown> }>(
  pregunta: T & { numericAnswer?: number; numericTolerance?: number }
): T {
  if (pregunta.questionTypeId !== QUESTION_TYPE.NUMERIC) return pregunta;
  if (typeof pregunta.numericAnswer !== 'number' || !Number.isFinite(pregunta.numericAnswer)) return pregunta;

  const settings = pregunta.settings ?? {};

  return {
    ...pregunta,
    settings: {
      ...settings,
      correctValue: settings.correctValue ?? pregunta.numericAnswer,
      ...(typeof pregunta.numericTolerance === 'number' && settings.tolerance === undefined
        ? { tolerance: pregunta.numericTolerance }
        : {})
    }
  };
}

function logAgentToolDebug(
  phase: 'start' | 'success' | 'error',
  toolName: string,
  details: { courseId: string; userId: string; args?: unknown; result?: unknown; error?: unknown }
) {
  const base = `[agent-tool:${phase}] ${toolName}`;

  if (phase === 'error') {
    console.error(base, {
      courseId: details.courseId,
      userId: details.userId,
      args: summarizeAgentDebugValue(details.args),
      error:
        details.error instanceof Error
          ? {
              message: details.error.message,
              stack: details.error.stack
            }
          : summarizeAgentDebugValue(details.error)
    });
    return;
  }

  console.info(base, {
    courseId: details.courseId,
    userId: details.userId,
    args: summarizeAgentDebugValue(details.args),
    result: summarizeAgentDebugValue(details.result)
  });
}

function sanitizeToolError(toolName: string, error: unknown): Error {
  if (error instanceof AppError) {
    return error;
  }

  const raw = error instanceof Error ? error.message : String(error);
  const looksLikeSqlLeak =
    /^Failed query:/i.test(raw) ||
    /\bparams:\s/i.test(raw) ||
    /\binvalid input syntax for type uuid\b/i.test(raw) ||
    /\bselect\s+.+\bfrom\s+/i.test(raw);

  if (looksLikeSqlLeak) {
    return new Error(
      `${toolName} failed because of an invalid or unknown ID. Call get_course_structure to fetch the current IDs and retry — never invent UUIDs.`
    );
  }

  return error instanceof Error ? error : new Error(raw);
}

/**
 * Shape returned to the MODEL when a tool fails.
 *
 * These errors used to be thrown, and a throw inside `execute` aborts the whole
 * stream: the round died, the teacher saw a red bubble, and had to re-send the
 * instruction — which re-ran every action that had already succeeded. The irony
 * was that the messages are written FOR the model ("call get_course_structure to
 * fetch real IDs and retry") and the model never got to read a single one.
 *
 * Returned as a result instead, the failure becomes an ordinary tool output the
 * model can act on: it reads the complaint and retries within the same round.
 * Runaway retries are bounded by `stopWhen: stepCountIs(MAX_STEPS_PER_ROUND)`.
 *
 * `ok: false` is the marker the dashboard keys on to paint the step as failed —
 * without it a returned error would render as a completed step.
 */
export interface AgentToolFailure {
  ok: false;
  error: string;
}

async function executeAgentTool<TArgs, TResult>(
  toolName: string,
  params: { orgId: string; userId: string; courseId: string; args?: TArgs },
  execute: () => Promise<TResult>
): Promise<TResult | AgentToolFailure> {
  logAgentToolDebug('start', toolName, {
    courseId: params.courseId,
    userId: params.userId,
    args: params.args
  });

  try {
    const result = await execute();

    logAgentToolDebug('success', toolName, {
      courseId: params.courseId,
      userId: params.userId,
      args: params.args,
      result
    });

    return result;
  } catch (error) {
    logAgentToolDebug('error', toolName, {
      courseId: params.courseId,
      userId: params.userId,
      args: params.args,
      error
    });

    // Logged at error level even though it is no longer thrown — a failure the
    // model quietly recovers from must still be visible in the API log, or the
    // only trace of a systematically broken tool is that rounds take more steps.
    const failure = sanitizeToolError(toolName, error);
    console.error(`[agent-tool:failed] ${toolName}: ${failure.message}`);

    // La causa real va aparte, para la auditoría: el modelo sólo lee el mensaje.
    return conCausa<AgentToolFailure>({ ok: false, error: failure.message }, error);
  }
}

export function buildAgentTools(
  orgId: string,
  userId: string,
  courseId: string,
  priorMessages: unknown[],
  _options?: {
    isOrgOnPaidPlan?: boolean;
    conversationId?: string | null;
    searchableDocumentId?: string | null;
    isBuilding?: boolean;
    /**
     * Contrasta cada leccion escrita contra las fuentes del curso. Ausente
     * cuando el curso no tiene ninguna, o cuando el chequeo esta apagado.
     */
    verificarFundamento?: Verificador;
    /** Necesario para `read_source`: el texto de las fuentes vive cacheado ahí. */
    redis?: RedisClient;
    /** El sub-agente que escribe una lección con contexto limpio. Ver `lesson-writer.ts`. */
    escribirLeccion?: EscritorDeLecciones;
    /**
     * El sub-agente que escribe las preguntas de un ejercicio a partir del
     * texto de las lecciones. Ver `question-writer.ts`.
     *
     * Ausente, `write_questions` se niega y dice cómo seguir: el constructor
     * puede escribirlas él con `create_exercise`, que ahora exige la evidencia
     * de cada pregunta igual que acá.
     */
    escribirPreguntas?: EscritorDePreguntas;
    /**
     * El sub-agente que compara una fuente nueva contra el curso ya escrito.
     * Ver `cambios-de-fuente.ts`.
     *
     * Ausente, `analyze_source_changes` se niega: sin él la alternativa es que
     * el agente lea el documento y las lecciones y decida solo, que es
     * exactamente lo que costó 153 segundos y cuatro reescrituras por tres
     * datos.
     */
    analizarCambios?: AnalistaDeCambios;
    /**
     * En qué paso de la ronda va. Ausente, las herramientas no avisan nada —
     * que es lo que corresponde donde no hay un techo de pasos que gastar.
     */
    presupuesto?: PresupuestoDePasos;
    /** Dónde anotar lo que la ronda cambió de verdad. Ver `round-ledger.ts`. */
    registro?: RegistroDeRonda;
    /**
     * El avance del plan aprobado, medido por el servidor al empezar la ronda
     * y después de cada paso. Sólo en una ronda que construye ese plan: el
     * chequeo de publicación lo usa para no dar por listo un curso a medio
     * construir. Ver `plan-antes-de-publicar.ts`.
     */
    progresoDelPlan?: () => PlanProgress | undefined;
    /** La lección que la docente tiene abierta en la pantalla. Ver `confirmarQueLeccionEs`. */
    leccionAbierta?: string;
    /**
     * Las lecciones que la orden de trabajo de esta ronda manda editar.
     *
     * Una edición sobre una lección que el plan mandó cambiar se rechequea
     * entera aunque nadie la haya marcado antes. El motivo es el mismo que el
     * de `revision-tras-editar.ts` y está medido: cambiar un dato por bloques
     * es lo correcto, pero un bloque nuevo es texto nuevo, y el único momento
     * en que se puede ver si trajo una afirmación que el material no sostiene
     * es justo después de escribirlo.
     *
     * Ausente fuera de un plan de cambios: entonces sólo se rechequea lo que
     * esta misma ronda dejó marcado, como hasta ahora.
     */
    leccionesBajoOrdenDeTrabajo?: ReadonlySet<string>;
    /**
     * Qué le manda hacer el plan a cada lección con una orden pendiente.
     *
     * Es el mismo conjunto que `leccionesBajoOrdenDeTrabajo`, con el dato que
     * ahí no hace falta y acá lo es todo: si la orden dice `edit` o `rewrite`.
     * Con `edit`, reescribir la lección entera está PROHIBIDO, no desaconsejado
     * — ver `negarReescrituraBajoOrden`.
     */
    accionPorLeccion?: ReadonlyMap<string, 'edit' | 'rewrite'>;
    /**
     * Si en esta conversación hay un plan aprobado TODAVÍA en construcción.
     * Sólo entonces `update_plan` tiene algo que enmendar: un plan terminado es
     * historia (ver `plan-vivo.ts`).
     */
    planEnConstruccion?: boolean;
    /**
     * Lo que escribió la docente en esta conversación, para comprobar que las
     * palabras que cita `update_plan` son suyas.
     */
    textosDeLaDocente?: readonly string[];
    /**
     * Lo que ella TECLEÓ: sin las preguntas del formulario ni el texto de los
     * botones. Es contra lo que se comprueban las reglas de un plan
     * (`reglas-del-plan.ts`). Ausente = `textosDeLaDocente`.
     */
    textosEscritosPorLaDocente?: readonly string[];
  }
): ToolSet {
  const conversationId = _options?.conversationId ?? null;
  const searchableDocumentId = _options?.searchableDocumentId ?? null;
  const isBuilding = _options?.isBuilding ?? false;
  const verificarFundamento = _options?.verificarFundamento;
  const redisParaFuentes = _options?.redis;
  const escribirLeccion = _options?.escribirLeccion;
  const escribirPreguntas = _options?.escribirPreguntas;
  const analizarCambios = _options?.analizarCambios;
  const leccionAbierta = _options?.leccionAbierta;
  const locale = IDIOMA;
  // Sin registro provisto, se anota en uno propio que nadie lee: asi las
  // llamadas a `anotarCambio` no tienen que preguntar si existe.
  const registro = _options?.registro ?? registroVacio();
  // Por ronda, igual que `registro` y por el mismo motivo: dos rondas
  // simultáneas se pisarían el contador. Ver `revision-tras-editar.ts`.
  const avisosDeFundamento = crearRegistroDeAvisos();
  /**
   * Las frases que `find_statements_in_course` ubicó en ESTA ronda, por frase.
   *
   * Por ronda y no por conversación a propósito. El plan de cambios que sale
   * después tiene que nombrar la lección de cada una, y si esto viviera en la
   * conversación, un «agregá una sección» pedido veinte mensajes más tarde se
   * negaría por frases que nadie mencionó — el mismo tropiezo que ya tuvo el
   * análisis de fuentes (ver `piezasSinCubrir`).
   */
  const frasesUbicadasEnLaRonda = new Map<string, FraseUbicada>();
  const leccionesBajoOrdenDeTrabajo = _options?.leccionesBajoOrdenDeTrabajo;
  const accionPorLeccion = _options?.accionPorLeccion;
  const progresoDelPlan = _options?.progresoDelPlan;
  const planEnConstruccion = _options?.planEnConstruccion ?? false;
  const textosDeLaDocenteDeLaRonda = _options?.textosDeLaDocente ?? [];
  // Para las reglas del plan, sólo lo que ella tecleó (sin las preguntas del
  // formulario ni el texto de los botones). Ver `reglas-del-plan.ts`.
  const textosEscritosDeLaRonda = _options?.textosEscritosPorLaDocente ?? textosDeLaDocenteDeLaRonda;

  /**
   * El riel: bajo una orden de EDICIÓN, la lección no se reescribe entera.
   *
   * ── Por qué es una negativa y no un consejo ──────────────────────────────
   *
   * El prompt ya decía «no reescribas para cambiar un dato», y el resultado
   * medido el 2026-09-22 fue éste: el servidor devolvió un aviso que el modelo
   * no podía satisfacer bloque por bloque (una etiqueta de diagrama, ver
   * `grounding-tokens.ts`), y a la segunda vuelta hizo lo único que se le
   * ocurrió para cerrarlo — `update_lesson_content` con la lección entera. En
   * una de las dos lecciones desaparecieron los tres «Caso 1/2/3» que ya
   * estaban marcados como ejemplo: 3 `data-ejemplo` → 0, reemplazados por un
   * diagrama que nadie pidió.
   *
   * Una reescritura no es una edición más grande: es una lección nueva. Todo lo
   * que el docente no pidió cambiar está en juego, y el plan que él aprobó dice
   * exactamente qué pidió. Así que acá se contesta que no, con el camino
   * correcto adentro del mismo mensaje.
   *
   * Con `rewrite` el camino es el escritor y no la mano del constructor: el
   * escritor escribe contra las fuentes y lo que devuelve se contrasta contra
   * ellas; un cuerpo tipeado por el constructor —que durante una construcción
   * no leyó ninguna fuente— se salta todo eso.
   */
  function negarReescrituraBajoOrden(
    lessonId: string,
    herramienta: 'write_lesson' | 'update_lesson_content' | 'create_lesson'
  ): void {
    const accion = accionPorLeccion?.get(lessonId);

    if (!accion) return;

    if (accion === 'edit') {
      throw new Error(
        'This lesson is under an EDIT order: change only the blocks the Plan Progress names, with ' +
          'replace_lesson_block (or edit_lesson_content for a fragment). A full rewrite is not allowed here ' +
          'because it discards everything the teacher did not ask to change — in one measured round it deleted ' +
          'three worked examples. If the lesson really needs to be written again, tell the teacher.'
      );
    }

    if (herramienta !== 'write_lesson') {
      throw new Error(
        'This lesson is under a REWRITE order: write it with write_lesson, passing its lessonId and the sources ' +
          'that carry it. A body you type yourself is never checked against the material, which is the whole ' +
          'point of rewriting it from the sources.'
      );
    }
  }

  /** Las lecciones sobre las que ya se preguntó en esta ronda. Ver `confirmarQueLeccionEs`. */
  const reescriturasConsultadas = new Set<string>();

  /**
   * «Esta lección» es la que la docente tiene abierta.
   *
   * Con una lección recién creada y vacía en pantalla, el modelo entiende «esta
   * lección» como la última que escribió ÉL, y le pisa el contenido. Medido el
   * 2026-12-28, repitiendo la sesión de una docente: de cuatro lecciones nuevas,
   * dos terminaron escritas encima de la anterior y la abierta quedó vacía —
   * aunque el contexto de la ronda dice cuál está abierta y que está vacía.
   *
   * Se niega UNA vez por lección, y antes de pagar el escritor: si de verdad le
   * pidieron reescribir la otra, repetir la llamada alcanza. No corre al construir
   * un plan ni sobre lo que el plan manda tocar: ahí la orden no es «esta».
   */
  async function confirmarQueLeccionEs(leccion: { id: string; title: string }): Promise<void> {
    if (!leccionAbierta || leccion.id === leccionAbierta || isBuilding) return;
    if (accionPorLeccion?.has(leccion.id) || reescriturasConsultadas.has(leccion.id)) return;
    if (textoDeLeccion(await contenidoGuardado(leccion.id)).length === 0) return;

    const abierta = await getLesson(leccionAbierta);

    if (textoDeLeccion(abierta.lessonLanguages?.find((ll) => ll.locale === IDIOMA)?.content ?? '').length > 0) return;

    reescriturasConsultadas.add(leccion.id);

    throw new Error(
      `Nothing was written. The teacher has "${abierta.title}" (${await manijas.manijaDe(abierta.id)}) open and it is ` +
        `EMPTY: "this lesson" means that one. This call would REPLACE "${leccion.title}", which already has content. ` +
        `If she is asking for the open lesson, call this again with its lessonId. Only if her message names ` +
        `"${leccion.title}" and asks to rewrite it, repeat this same call.`
    );
  }

  /**
   * Lecciones que ya se rechequearon por orden de trabajo en esta ronda.
   *
   * Tope de uno por lección, y sólo para las que NO están marcadas: editar una
   * lección larga son diez o quince llamadas a `replace_lesson_block`, y salir
   * a la red en cada coma costaría quince verificaciones del mismo texto casi
   * idéntico. Una lección marcada no cuenta contra este tope: ahí el lazo está
   * abierto y el rechequeo es justamente lo que lo cierra.
   */
  const rechequeadasPorOrden = new Set<string>();

  /**
   * El texto de las fuentes del curso, leído una sola vez por ronda y sólo si
   * alguna herramienta lo pide: la búsqueda (`search_document` sin adjunto) y el
   * contraste de una lección guardada sin fuentes declaradas
   * (`fuentes-para-contrastar.ts`).
   */
  let documentosDelCursoPromesa: Promise<FuenteParaBuscar[]> | null = null;
  const documentosDelCurso = (): Promise<FuenteParaBuscar[]> => {
    documentosDelCursoPromesa ??= listCourseSources(courseId).then((documentos) =>
      documentos.map((documento) => ({ id: documento.id, fileName: documento.fileName, text: documento.text ?? '' }))
    );
    return documentosDelCursoPromesa;
  };
  const cargarFuentesDelCurso = (): Promise<FuenteVista[]> =>
    documentosDelCurso().then((documentos) => documentos.map(({ fileName, text }) => ({ fileName, text })));

  /**
   * Los mensajes de la conversación: los guardados y los de esta ronda.
   *
   * De la base, con el `conversationId` de la ronda, porque los mensajes que
   * llegan en el pedido pueden ser sólo los últimos; y los de la ronda también,
   * porque el turno en curso todavía no está guardado. Una lectura por ronda y
   * sólo si alguna herramienta la pide. Sin un id de conversación de verdad no
   * se sale a la base: no hay nada que leer.
   */
  let mensajesPromesa: Promise<unknown[]> | null = null;
  const mensajesDeLaConversacion = (): Promise<unknown[]> => {
    mensajesPromesa ??= (
      conversationId && esUuid(conversationId)
        ? getChatConversation(conversationId, userId)
            .then((fila) => (Array.isArray(fila?.messages) ? (fila.messages as unknown[]) : []))
            .catch((error: unknown) => {
              console.error('[fundamento] no se pudo leer la conversación para contrastar los datos:', error);
              return [] as unknown[];
            })
        : Promise.resolve([] as unknown[])
    ).then((guardados) => [...guardados, ...(Array.isArray(priorMessages) ? priorMessages : [])]);

    return mensajesPromesa;
  };

  /**
   * Dónde más buscar un dato que no está en las fuentes de la lección.
   *
   * Las palabras de la docente (sus mensajes, no los del asistente) y el ítem
   * del plan que aprobó, buscado por el título de la lección o por el que el
   * registro del plan guardó para su `planKey`. Con `conCurso`, además, todas
   * las fuentes del curso — sólo cuando el contraste principal fue contra las
   * de la lección; si ya fue contra el curso, sumarlas otra vez no agrega nada.
   *
   * Lo que se encuentra acá va al informe con su rótulo y no vuelve al modelo.
   * Ver `RespaldoAmpliado` en `grounding-tokens.ts`.
   */
  async function referenciasAmpliadas(params: {
    titulos: Array<string | null | undefined>;
    planKey?: string;
    conCurso: boolean;
  }): Promise<ReferenciasAmpliadas> {
    const mensajes = await mensajesDeLaConversacion();
    const titulos = [...params.titulos];

    if (params.planKey) {
      const registroDelPlan = await readPlanRegistry(runScope).catch(() => []);

      titulos.push(registroDelPlan.find((fila) => fila.key === params.planKey)?.title);
    }

    return {
      pedido: palabrasDeLaDocente(mensajes),
      plan: textoDelItemDelPlan(mensajes, titulos),
      ...(params.conCurso ? { curso: await cargarFuentesDelCurso() } : {})
    };
  }

  /**
   * El informe de la lección, al día después de una edición por bloque.
   *
   * ── Qué se midió ─────────────────────────────────────────────────────────
   *
   * Producción, 2026-09-29: el informe se escribía sólo al guardar la lección
   * entera. Tres lecciones seguían listando datos que un retoque posterior ya
   * había sacado —una tecla, un «24 horas»— y la docente iba a ver como dudoso
   * algo que ya no estaba.
   *
   * Es determinista y no sale a la red: los datos se vuelven a buscar con el
   * MISMO alcance con que se escribió el informe (`sources`, o el curso entero
   * si así se contrastó), más los rótulos del alcance ampliado. Mezclar el
   * alcance del retoque —que no sabe las fuentes de la lección— con el del
   * informe lo volvería incoherente. Las afirmaciones del juez no se tocan:
   * volver a juzgarlas es otra llamada, y eso lo decide el rechequeo.
   *
   * Una lección sin informe (la escribió la docente) no gana uno por un
   * retoque, y un informe que no se puede actualizar no falla la edición.
   */
  async function recalcularInforme(params: {
    lessonId: string;
    lessonTitle: string;
    /** La lección completa YA guardada. */
    contenido: string;
    /** El informe que tenía, tal como se leyó. */
    informe: unknown;
  }): Promise<void> {
    if (!params.informe || typeof params.informe !== 'object') return;

    const informe = params.informe as Record<string, unknown>;

    try {
      const nombres = Array.isArray(informe.sources)
        ? informe.sources.filter((nombre): nombre is string => typeof nombre === 'string' && nombre.trim().length > 0)
        : [];
      const contraCurso = informe.checkedAgainst === 'course';
      let fuentes: FuenteVista[] = [];

      if (contraCurso) {
        fuentes = await cargarFuentesDelCurso();
      } else if (nombres.length > 0) {
        const delCurso = await documentosDelCurso();

        fuentes = nombres
          .map((nombre) => buscarFuente(nombre, delCurso))
          .filter((fuente): fuente is FuenteParaBuscar => !!fuente)
          .map(({ fileName, text }) => ({ fileName, text }));
      }

      const conTexto = fuentes.filter((fuente) => fuente.text.trim().length > 0);
      const previos = Array.isArray(informe.tokenWarnings) ? (informe.tokenWarnings as HallazgoDeToken[]) : [];

      // Las fuentes contra las que se escribió el informe ya no están
      // (renombradas, borradas): no hay contra qué volver a buscar. Recalcular
      // contra nada daba una lista vacía, y el informe se leía como limpio.
      const sinContraQueBuscar = conTexto.length === 0 && (contraCurso || nombres.length > 0);

      const tokenWarnings = sinContraQueBuscar
        ? previos
        : arrastrarDecisiones(
            await tokensDeLaLeccion({
              html: params.contenido,
              fuentes: conTexto,
              cargarAmpliacion: () => referenciasAmpliadas({ titulos: [params.lessonTitle], conCurso: !contraCurso })
            }),
            previos
          );

      await updateLessonQuery(params.lessonId, {
        buildReport: {
          ...informe,
          tokenWarnings,
          // Las marcas también pueden haber cambiado con el retoque.
          unsupportedPassages: extraerPasajesSinFuente(params.contenido),
          examples: extraerEjemplos(params.contenido),
          revisedAt: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('[lesson] no se pudo actualizar el informe tras la edición:', error);
    }
  }

  /**
   * Lo que se vuelve a mirar después de una edición quirúrgica.
   *
   * Los dos tools que editan sin reescribir —`replace_lesson_block` y
   * `edit_lesson_content`— no pasan por `writeLessonBody`, así que los chequeos
   * de una lección entera no corren solos ahí. Rechequean en dos casos:
   *
   * - La lección quedó MARCADA en esta ronda: el lazo está abierto y cerrarlo
   *   es el motivo de `revision-tras-editar.ts` (arreglar la frase citada no es
   *   arreglar la afirmación: seguía en otros cinco lugares).
   * - La lección está en la ORDEN DE TRABAJO de la ronda: el plan mandó
   *   cambiarla, o sea que lo que se acaba de escribir es texto nuevo. Acá el
   *   tope es uno por lección y por ronda, porque una edición por bloques son
   *   diez o quince llamadas y no se sale a la red por cada coma.
   *
   * Los dos chequeos van juntos y sobre la lección ENTERA, porque el recorte al
   * fragmento es justamente el defecto que se está tapando.
   */
  async function revisarLeccionEditada(params: {
    lessonId: string;
    lessonTitle: string;
    /** La lección completa YA guardada. */
    contenido: string;
  }): Promise<{
    groundingWarnings?: string[];
    unsupportedTokens?: string[];
    groundingResolved?: boolean;
    groundingStatus?: EstadoDelFundamento;
    groundingReason?: string;
  }> {
    const marcada = tieneAvisosAbiertos(avisosDeFundamento, params.lessonId);
    const porOrden =
      !marcada &&
      (leccionesBajoOrdenDeTrabajo?.has(params.lessonId) ?? false) &&
      !rechequeadasPorOrden.has(params.lessonId);

    if (!marcada && !porOrden) return {};

    // Se anota antes de salir a la red: si la llamada falla, el tope igual se
    // gastó. Lo contrario —anotar después— haría que una caída del proveedor
    // habilitara un reintento por cada bloque que quede por editar.
    if (porOrden) rechequeadasPorOrden.add(params.lessonId);

    const revision = await revisarTrasEditar({
      registro: avisosDeFundamento,
      lessonId: params.lessonId,
      lessonTitle: params.lessonTitle,
      contenido: params.contenido,
      verificarFundamento,
      bajoOrdenDeTrabajo: porOrden
    });

    if (!revision) return {};

    /**
     * Y la mitad determinista, que es la que caza lo otro.
     *
     * El verificador con modelo mira afirmaciones; un bloque nuevo que trae un
     * teléfono o un nombre que no está en ninguna fuente pasa por debajo de él.
     * Contra las fuentes del CURSO —no las de la lección, que acá no se saben—,
     * sin lo que el escritor marcó, y sin lo que dijo la docente o dice el plan:
     * eso no es un invento, aunque ninguna fuente lo traiga.
     */
    const contraste = await fuentesParaContrastar({ cargarDelCurso: cargarFuentesDelCurso });
    const unsupportedTokens =
      contraste.alcance !== 'none'
        ? redactarTokens(
            await tokensDeLaLeccion({
              html: params.contenido,
              fuentes: contraste.fuentes,
              cargarAmpliacion: () => referenciasAmpliadas({ titulos: [params.lessonTitle], conCurso: false })
            })
          )
        : [];

    return {
      groundingWarnings: revision.groundingWarnings,
      unsupportedTokens,
      ...(revision.resuelto ? { groundingResolved: true } : {}),
      // Que el rechequeo no haya corrido es información: el aviso que se estaba
      // arreglando sigue abierto y nadie volvió a mirarlo.
      ...(revision.estado !== 'ok'
        ? { groundingStatus: revision.estado, ...(revision.motivo ? { groundingReason: revision.motivo } : {}) }
        : {})
    };
  }

  /**
   * Las piezas del curso donde el análisis encontró el valor viejo y que el
   * plan de cambios NO toca.
   *
   * La cuenta la hace el servidor con el mismo barrido que usa el ancla, así
   * que «el plan deja esto afuera» es una medición y no una opinión. Devuelve
   * la lista vacía cuando no hay análisis en esta conversación: un plan de
   * cambios pedido a mano («sacá la sección 3») no tiene nada contra qué
   * contrastarse y sigue andando igual que siempre.
   */
  async function piezasSinCubrir(params: {
    mapa: Awaited<ReturnType<typeof manijas.mapa>>;
    /** Los ids que los ítems `edit`/`rewrite` del plan ya nombran. */
    tocados: ReadonlySet<string>;
  }): Promise<Array<{ handle: string; title: string; questionIds?: number[]; values: string[] }>> {
    /**
     * Si el análisis no se puede leer, el plan NO sale.
     *
     * Devolvía lista vacía ante cualquier falla, y una lista vacía es
     * exactamente «no había análisis contra qué contrastar»: el plan se
     * dibujaba entero sin que nadie mirara si callaba piezas, que es el riel
     * que esto vino a poner. Una caída de la base no puede leerse igual que
     * «todo bien». Se niega con un motivo que el modelo puede atender
     * (reintentar), en vez de pasar en silencio.
     */
    const analisis = await leerAnalisisDeFuente(runScope).catch((error: unknown) => {
      const motivo = error instanceof Error ? error.message : String(error);

      console.error('[generate_course_plan] no se pudo leer el análisis de la fuente:', error);

      throw new Error(
        `Could not read the source analysis of this conversation (${motivo}), so the plan could not be checked ` +
          'against it and was NOT shown to the teacher. Call generate_course_plan again with the same plan.'
      );
    });

    const valores = analisis.flatMap((fila) => fila.cambios.map(valorDelCambio));

    if (valores.length === 0) return [];

    /**
     * Las piezas que un plan ANTERIOR ya cerró no se vuelven a reclamar.
     *
     * El análisis vive en la conversación entera, así que sin esto el segundo
     * plan de cambios de la misma charla vuelve a barrer todo el curso. Y una
     * ocurrencia legítima que quedó atrás —la «2 horas» que es del P1, no la
     * del P2 que cambió la circular— no se puede sacar del barrido: es texto
     * correcto. El mecanismo para eso YA existe y ya se usó, sólo que acá no se
     * consultaba: `confirm_change_applied` (el modelo declaró por qué lo que
     * queda es de otra regla) y `skip: true` (el docente aprobó dejarla como
     * está). Sin esto, pedir después «agregá una sección sobre feriados» se
     * negaba por una lección que nadie mencionó, y la única salida era meter un
     * ítem `skip` sobre ella en un plan que no tiene nada que ver.
     */
    const registroDelPlan = await readPlanRegistry(runScope).catch((error: unknown) => {
      console.error('[generate_course_plan] no se pudo leer el registro del plan:', error);

      return [];
    });
    const yaResueltas = new Set(
      registroDelPlan
        .filter((fila) => !!fila.entityId && (!!fila.confirmed || fila.skip === true))
        .map((fila) => fila.entityId as string)
    );

    const estado = await estadoDelContenido(courseId, locale);
    const lecciones = [...params.mapa.sections.flatMap((s) => s.lessons), ...params.mapa.unfiled.lessons];
    const tituloPorId = new Map<string, string>([
      ...lecciones.map((leccion) => [leccion.id, leccion.title] as const),
      ...[...params.mapa.sections.flatMap((s) => s.exercises), ...params.mapa.unfiled.exercises].map(
        (ejercicio) => [ejercicio.id, ejercicio.title] as const
      )
    ]);

    const ocurrencias = barrerValores({
      valores,
      lecciones: lecciones.map((leccion) => ({
        id: leccion.id,
        title: leccion.title,
        content: estado.textoPorLeccion.get(leccion.id) ?? ''
      })),
      preguntas: [...estado.preguntasPorEjercicio.values()].flat()
    });

    // La etiqueta que muestra el barrido es la frase larga, o la clave cuando el
    // cambio no trae otra cosa: el mismo índice que arma `atarPlanDeCambios`.
    const valorPorEtiqueta = new Map(valores.map((valor) => [valor.old.trim() || (valor.key ?? '').trim(), valor]));
    const porPieza = new Map<string, { handle: string; title: string; questionIds: number[]; values: Set<string> }>();

    for (const ocurrencia of ocurrencias) {
      const id = ocurrencia.lessonId ?? ocurrencia.exerciseId;

      if (!id || params.tocados.has(id) || yaResueltas.has(id)) continue;

      const valor = valorPorEtiqueta.get(ocurrencia.valorViejo);
      const pieza = porPieza.get(id) ?? {
        handle: manijaDe(params.mapa, id),
        title: tituloPorId.get(id) ?? '',
        questionIds: [],
        values: new Set<string>()
      };

      if (valor) pieza.values.add(`«${(valor.key ?? '').trim() || valor.old}» → «${valor.new}»`);
      if (typeof ocurrencia.questionId === 'number' && !pieza.questionIds.includes(ocurrencia.questionId)) {
        pieza.questionIds.push(ocurrencia.questionId);
      }

      porPieza.set(id, pieza);
    }

    return [...porPieza.values()].map((pieza) => ({
      handle: pieza.handle,
      title: pieza.title,
      ...(pieza.questionIds.length > 0 ? { questionIds: pieza.questionIds } : {}),
      values: [...pieza.values]
    }));
  }

  /** Lo que `read_source` ya devolvió en esta ronda. Ver `relecturas.ts`. */
  const lecturasDeLaRonda = new Map<string, LecturaRegistrada>();

  // Images are the only tool here that spends money per call rather than per
  // token, so the guard has to live where the calls are counted. The tool set is
  // rebuilt for each round, which makes this counter per-round by construction.
  let imagesGenerated = 0;

  // Y el contador global no alcanza: la regla real es una imagen POR LECCIÓN, y
  // para verla hay que saber de qué lección se trata. Ver
  // `decidirSiGenerarImagen`, que documenta la ronda que pagó cuatro imágenes
  // que nadie insertó.
  const leccionesConImagen = new Set<string>();

  /**
   * La imagen que ya se generó en esta ronda, por lección, y la del banner.
   *
   * Medido el 2026-11-03: generó la ilustración de una lección y no la insertó.
   * Al volver a pedirla, la negativa le decía «the <img> is already in its
   * body» —falso— y no le devolvía la imagen, así que no tenía cómo
   * recuperarla: reintentó diez veces y al final la pidió sin `lessonId`, que
   * esquivaba el tope. Ahora la negativa trae el `html` y dice si de verdad
   * está en el cuerpo.
   */
  const imagenesDeLaRonda = new Map<string, { url: string; html: string }>();

  /** Si el cuerpo guardado de la lección, en el idioma del curso, contiene esa imagen. */
  async function imagenEstaEnLaLeccion(lessonId: string, url: string): Promise<boolean> {
    try {
      const leccion = (await getLesson(lessonId)) as {
        lessonLanguages?: Array<{ locale: string; content: string | null }>;
      };
      const cuerpo = leccion.lessonLanguages?.find((ll) => ll.locale === locale)?.content ?? '';

      return cuerpo.includes(url);
    } catch {
      // Sin poder mirarlo no se afirma nada: se le dice que no está, y lo peor
      // que puede pasar es que la inserte dos veces, que se ve y se arregla.
      return false;
    }
  }

  /**
   * Cuántas veces se reemplazó cada bloque en esta ronda, y en qué pasos.
   *
   * El bucle medido el 2026-11-03: los mismos tres bloques reemplazados nueve
   * veces cada uno en una ronda, todos con `updated: true`. El guardia de
   * «bloque idéntico» sólo frena la copia exacta; las variantes pasaban.
   */
  const reemplazosPorBloque = new Map<string, number[]>();

  /**
   * Lecciones escritas en esta ronda sin un plan aprobado.
   *
   * ── Por qué hay un tope ──────────────────────────────────────────────────
   *
   * Medido el 2026-09-12 con el mismo pedido, dos veces: sin fuentes el agente
   * escribió tres lecciones de una y armó el examen; con fuentes propuso un
   * plan y esperó. O sea que pasar por el plan —el único camino donde el
   * docente ve la forma ANTES de que se escriban treinta mil caracteres, donde
   * cada lección declara de qué fuente sale, y donde se mide la cobertura—
   * dependía del azar.
   *
   * El tope no prohíbe escribir: una o dos lecciones sueltas son un pedido
   * normal y siguen andando. Lo que corta es construir un curso entero de
   * prendida, que es otra cosa y tiene su camino.
   *
   * Como el juego de herramientas se rearma en cada ronda, el contador es por
   * ronda por construcción.
   */
  let leccionesEscritasSinPlan = 0;
  /** Dos son un pedido suelto; a la tercera ya es un curso, y eso va por el plan. */
  const MAX_LECCIONES_SIN_PLAN = 2;
  const runScope = { orgId, courseId, conversationId, userId };

  /**
   * Si el ejercicio ya tiene entregas, el cambio no se escribe: se propone.
   *
   * Devuelve lo que la herramienta le contesta al modelo cuando quedó como
   * propuesta, o `undefined` si no hay entregas y se puede escribir como
   * siempre. Ver `cambios-con-entregas.ts`: doce preguntas agregadas a un examen
   * ya rendido bajaron cincuenta notas, y nadie las había pedido.
   */
  async function proponerSiTieneEntregas(params: {
    herramienta: string;
    exerciseId: string;
    exerciseTitle: string;
    /** Las preguntas de hoy, para el máximo de antes. */
    preguntasDeHoy: ReadonlyArray<{ points?: number | null }>;
    cuerpo: CuerpoDePropuesta;
    /** El máximo después del cambio. Ausente: el de hoy más lo agregado. */
    maximoDespues?: number;
    agregadas?: { cantidad: number; puntos: number };
    cambios?: string[];
  }): Promise<Record<string, unknown> | undefined> {
    const entregas = await entregasDelEjercicio(params.exerciseId);

    if (entregas.cantidad === 0) return undefined;

    const maximoAntes = params.preguntasDeHoy.reduce((suma, pregunta) => suma + Number(pregunta.points ?? 0), 0);
    const impacto = calcularImpacto({
      tipo: params.cuerpo.tipo,
      entregas,
      maximoAntes,
      maximoDespues:
        params.cuerpo.tipo === 'borrar' ? 0 : (params.maximoDespues ?? maximoAntes + (params.agregadas?.puntos ?? 0)),
      ...(params.agregadas ? { agregadas: params.agregadas } : {}),
      ...(params.cambios ? { cambios: params.cambios } : {})
    });

    const respuesta = await proponerCambioConEntregas({
      alcance: runScope,
      herramienta: params.herramienta,
      exerciseId: params.exerciseId,
      exerciseTitle: params.exerciseTitle,
      cuerpo: params.cuerpo,
      impacto
    });

    anotarCambio(registro, 'propuso', params.exerciseTitle, {
      entidad: { tipo: 'Exercise', id: params.exerciseId },
      cambios: [resumenDelImpacto(impacto)]
    });

    return respuesta;
  }

  /**
   * Manijas cortas: toda herramienta acepta `S2.L3` donde acepta un id.
   *
   * El mapa se carga una vez por ronda y se tira cuando algo se crea, se borra
   * o se mueve — las manijas son POSICIONALES, así que una sección nueva corre
   * las de todo lo que venía después. Ver `manijas.ts`.
   */
  const manijas = crearResolutorDeManijas(() =>
    Promise.all([listCourseSections(courseId), getCourseContentItems(courseId)]).then(([secciones, items]) =>
      mapaDelCurso(secciones, items)
    )
  );

  /** El borrado de esta ronda: el tope sin lista y lo declarado antes. Ver `borrado-en-lote.ts`. */
  const borradoEnLote = crearBorradoEnLote({
    almacen: (_options?.redis as AlmacenDeListas | undefined) ?? null,
    conversationId: _options?.conversationId ?? null
  });

  /** Se llama justo antes de borrar: si da permiso, cuenta la pieza como borrada. */
  async function exigirPermisoParaBorrar(id: string): Promise<void> {
    const permiso = await borradoEnLote.pedirPermiso(id);

    if (!permiso.ok) throw new Error(permiso.motivo);
  }

  /**
   * El bloque de preguntas de un ejercicio: `S1.E1.B2`, `B2`, o su id.
   *
   * Los bloques no están en el mapa del curso —viven colgados de un ejercicio—
   * así que se resuelven contra la lista de ese ejercicio, y sólo cuando hace
   * falta: un id se contesta sin salir a buscar nada.
   */
  async function resolverBloqueDeEjercicio(exerciseId: string, valor: string): Promise<string> {
    if (esUuid(valor)) return valor.trim();

    const bloques = await getExerciseSectionsByExerciseId(exerciseId);

    return resolverBloque(
      valor,
      bloques.map((bloque) => ({
        id: bloque.id,
        title: bloque.title,
        order: bloque.order,
        createdAt: bloque.createdAt
      })),
      manijaDe(await manijas.mapa(), exerciseId)
    );
  }

  /**
   * Idempotency guard for the create_* tools.
   *
   * Returns the id already built for `planKey`, or null if there is none (or the
   * row it pointed at is gone — the teacher may have deleted it by hand). A
   * non-null result means the caller must NOT insert: the plan item is already
   * satisfied.
   *
   * This is deliberately the last line of defence rather than the only one. The
   * Plan Progress anchor can still misjudge an item and tell the model to create
   * it a second time; this makes that harmless instead of producing the duplicate
   * sections and lessons teachers were seeing.
   */
  async function findBoundEntity(
    planKey: string | undefined,
    kind: 'section' | 'lesson' | 'exercise'
  ): Promise<string | null> {
    if (!planKey) return null;

    try {
      const binding = await resolvePlanBinding({ ...runScope, planKey });

      if (!binding?.entityId) return null;

      if (kind === 'section') await verifySectionBelongsToCourse(binding.entityId, courseId);
      else if (kind === 'lesson') await verifyLessonBelongsToCourse(binding.entityId, courseId);
      else await verifyExerciseBelongsToCourse(binding.entityId, courseId);

      return binding.entityId;
    } catch {
      // Stale binding (row deleted, or moved to another course) — treat the plan
      // item as unbuilt and let the create proceed.
      return null;
    }
  }

  /** Record the row a plan item was built into. Best-effort: never fails a create. */
  async function recordBinding(planKey: string | undefined, entityId: string): Promise<void> {
    if (!planKey) return;

    try {
      await bindPlanItem({ ...runScope, planKey, entityId });
    } catch (error) {
      console.error('[agent-tool] failed to bind plan item', planKey, error);
    }
  }

  /** Lo que se le contesta al modelo cuando la lección ya existía, escrita, y no se tocó. */
  async function leccionYaEscrita(leccion: { id: string; title: string; order: number }) {
    return {
      id: leccion.id,
      handle: await manijas.manijaDe(leccion.id),
      title: leccion.title,
      order: leccion.order,
      reused: true,
      contentWritten: false,
      note: 'This section already has this lesson, with content, so nothing was created and it was NOT overwritten. Treat it as built. If the teacher explicitly asked to rewrite it, call write_lesson with this lessonId.'
    };
  }

  /**
   * La lección de un ítem del plan: la que ya se construyó para él, o una nueva.
   *
   * Compartida por `create_lesson` y `write_lesson` para que no puedan divergir
   * en lo único que importa acá, que es no duplicar. Con una copia en cada una,
   * el primer arreglo de idempotencia llegaría a una sola.
   */
  async function crearOReusarLeccion(args: {
    sectionId: string;
    title: string;
    order: number;
    planKey?: string;
  }): Promise<{
    id: string;
    title: string;
    order: number;
    reused: boolean;
    /**
     * Sólo para una lección hallada por título: ya tenía contenido. Quien llama
     * NO la escribe. Una atadura del registro la construyó esta conversación y
     * reescribirla es un reintento; una hallada por título la escribió otra, y
     * pisarla borraría el trabajo de alguien.
     */
    yaEscritaPorOtro?: boolean;
  }> {
    // La manija se resuelve ACÁ y no en cada herramienta: `create_lesson` y
    // `write_lesson` comparten este camino, y una manija que funcionara en una
    // sola de las dos sería peor que no tenerla.
    const sectionId = await manijas.seccion(args.sectionId);

    await verifySectionBelongsToCourse(sectionId, courseId);

    const boundId = await findBoundEntity(args.planKey, 'lesson');

    if (boundId) {
      // getLesson throws when missing; the binding was just verified, so a
      // failure here is a race, not a real absence — fall back to the args.
      const existing = await getLesson(boundId).catch(() => null);

      return {
        id: boundId,
        title: existing?.title ?? args.title,
        order: existing?.order ?? args.order,
        reused: true
      };
    }

    // Sin atadura: mirar si esta sección ya tiene esta lección. Ver pieza-existente.ts.
    const equivalente = piezaEquivalente(await getCourseContentItems(courseId), {
      tipo: 'lesson',
      sectionId,
      titulo: args.title
    });

    if (equivalente?.id) {
      await recordBinding(args.planKey, equivalente.id);

      return {
        id: equivalente.id,
        title: equivalente.title ?? args.title,
        order: equivalente.order ?? args.order,
        reused: true,
        yaEscritaPorOtro: piezaConContenido(equivalente)
      };
    }

    const lesson = await createLesson(courseId, {
      title: args.title,
      courseId,
      sectionId,
      order: args.order
    });
    // El curso cambió de forma: la lección nueva todavía no tiene manija, y las
    // de sus hermanas pueden haberse corrido.
    manijas.invalidar();
    // Bind before writing the body: if the content write fails, the retry has to
    // find this lesson and fill it, not create a second one.
    await recordBinding(args.planKey, lesson.id);

    return { id: lesson.id, title: lesson.title ?? args.title, order: lesson.order ?? args.order, reused: false };
  }

  /**
   * Las lecciones cuyo contenido cubre un ejercicio: la suya si está atado a
   * una, o las de su sección. Vacío cuando no hay ninguna: el examen final vive
   * en una sección sin lecciones, y ahí el control no tiene contra qué comparar
   * (lo cubre el prompt, que manda leer cada sección antes de su bloque).
   */
  async function leccionesQueCubre(params: { lessonId?: string; sectionId?: string }): Promise<LeccionObjetivo[]> {
    if (!params.lessonId && !params.sectionId) return [];

    const items = await getCourseContentItems(courseId);

    if (params.lessonId) {
      const leccion = items.find((item) => item.id === params.lessonId);

      return [{ id: params.lessonId, title: leccion?.title ?? null }];
    }

    return items
      .filter((item) => item.sectionId === params.sectionId && String(item.type).toLowerCase() === 'lesson')
      .map((item) => ({ id: item.id, title: item.title }));
  }

  /**
   * El texto plano contra el que se comprueba la evidencia de cada pregunta.
   *
   * Cuando el ejercicio no cuelga de ninguna lección se miran TODAS las del
   * curso, y no ninguna: ese es el examen final, que vive en una sección sin
   * lecciones y evalúa el curso entero. Dejarlo sin nada contra qué comparar era
   * dejar justo al examen más largo sin ningún control.
   */
  async function textosParaEvidencia(
    objetivo: readonly LeccionObjetivo[]
  ): Promise<{ textos: string[]; lecciones: LeccionObjetivo[] }> {
    const contenidos = await getCourseLessonContents(courseId, locale);
    const ids = new Set(objetivo.map((leccion) => leccion.id));
    const elegidas = ids.size > 0 ? contenidos.filter((fila) => ids.has(fila.id)) : contenidos;

    return {
      textos: elegidas.map((fila) => textoDeLeccion(fila.content ?? '')).filter((texto) => texto.length > 0),
      lecciones: elegidas.map((fila) => ({ id: fila.id, title: fila.title }))
    };
  }

  /**
   * La compuerta: ninguna pregunta se crea si su evidencia no está en el curso.
   *
   * Rechaza la llamada ENTERA y no las preguntas malas, a diferencia de
   * `write_questions`. Acá las escribió el modelo que está conversando, tiene
   * las lecciones a un `read_lessons` de distancia y puede rehacer la llamada
   * con las frases bien copiadas; crear ocho de diez en silencio le escondería
   * que dos se perdieron.
   */
  async function exigirEvidencias(
    preguntas: ReadonlyArray<{ question: string; evidence?: string | null }>,
    objetivo: readonly LeccionObjetivo[]
  ): Promise<void> {
    if (preguntas.length === 0) return;

    const { textos, lecciones } = await textosParaEvidencia(objetivo);
    const { rechazadas } = verificarEvidencias(preguntas, textos);

    if (rechazadas.length > 0) throw new Error(avisoDeEvidencia(rechazadas, lecciones));
  }

  /**
   * La evidencia viaja con la pregunta, en `settings`.
   *
   * No es decoración: es lo que permite auditar después de qué frase salió cada
   * pregunta, igual que el informe de construcción de una lección dice de qué
   * fuente salió. Sin guardarla, el control sólo existiría en el instante de la
   * creación y nadie podría revisarlo.
   */
  function settingsConEvidencia(pregunta: {
    evidence?: string | null;
    settings?: Record<string, unknown>;
  }): Record<string, unknown> | undefined {
    const evidence = pregunta.evidence?.trim();

    if (!evidence) return pregunta.settings;

    return { ...(pregunta.settings ?? {}), evidence };
  }

  const herramientas: ToolSet = {
    read_source: tool({
      description:
        'Read one of the source documents the teacher attached to this course, by id from the "## Course Sources — index" list. Returns the text with line numbers, in pages: pass `offset` (the line to start at) and `limit` to keep reading a long document. Read the source BEFORE writing anything that claims to come from it — the index tells you what exists, this tells you what it says. If you do not know which source covers a topic, search first with search_document instead of opening them one by one. Reading the same lines of the same source twice in one round is refused: older results are trimmed from your context, so a second read would show you nothing new.',
      inputSchema: readSourceParam,
      execute: async (args) => {
        return executeAgentTool('read_source', { orgId, userId, courseId, args }, async () => {
          if (!redisParaFuentes) {
            throw new Error('Source reading is unavailable on this turn.');
          }

          const clave = claveDeLectura({
            sourceId: args.sourceId,
            offset: args.offset,
            limit: args.limit,
            limitePorDefecto: LINEAS_POR_LECTURA
          });
          const previa = lecturasDeLaRonda.get(clave);

          // Contestado y no lanzado: un error invita a reintentar, y reintentar
          // es exactamente el bucle que esto corta. Ver `relecturas.ts`.
          if (previa) {
            return { alreadyRead: true, fileName: previa.fileName, note: notaDeRelectura(previa) };
          }

          const lectura = await leerFuente({
            documentId: args.sourceId,
            courseId,
            redis: redisParaFuentes,
            offset: args.offset,
            limit: args.limit
          });

          if (!lectura) {
            // Devuelto como resultado y no lanzado: el modelo lo lee, corrige el
            // id contra el índice y reintenta dentro de la misma ronda.
            throw new Error(
              `No source with id "${args.sourceId}" belongs to this course. Copy an id from the "## Course Sources — index" list — do not invent one.`
            );
          }

          // Anotada DESPUÉS de leer: una lectura que falló no cuenta como hecha.
          lecturasDeLaRonda.set(clave, {
            fileName: lectura.fileName,
            desde: lectura.desdeLinea,
            hasta: lectura.hastaLinea,
            paso: _options?.presupuesto?.paso
          });

          return {
            fileName: lectura.fileName,
            fromLine: lectura.desdeLinea,
            toLine: lectura.hastaLinea,
            totalLines: lectura.totalLineas,
            content: lectura.content,
            ...(lectura.hayMas
              ? {
                  more: `${lectura.totalLineas - lectura.hastaLinea} more line(s). Call read_source again with offset ${lectura.hastaLinea + 1} to continue.`
                }
              : {})
          };
        });
      }
    }),

    inspect_spreadsheet: tool({
      description:
        'Look inside an Excel workbook that is a course source. Its text (what read_source returns) is only a MAP of the workbook — sheets, which sheet feeds which, named ranges, formulas grouped into rules, sample rows. This tool reads the workbook itself: "range" shows the values and formulas of a range; "trace" follows where a cell value comes from, step by step back to the typed data (and warns when it comes from another file we do not have); "dependents" lists everything that uses a cell; "find" searches values and formulas; "sheet" shows one sheet in full detail. Formulas come written as a Spanish-language Excel shows them (SUMA, BUSCARV, ";"). Values are the ones Excel saved: nothing is recalculated. Use it before explaining how a number is obtained, and before writing a lesson or exercise about part of the workbook.',
      inputSchema: inspectSpreadsheetParam,
      execute: async (args) => {
        return executeAgentTool('inspect_spreadsheet', { orgId, userId, courseId, args }, async () => {
          const { fileName, consulta } = await planillaDeLaFuente(args.sourceId, courseId);
          const pedir = (campo: string, valor: string | undefined) => {
            if (!valor?.trim()) throw new Error(`Action "${args.action}" needs "${campo}".`);
            return valor;
          };

          const resultado =
            args.action === 'range'
              ? await consulta.rango(pedir('ref', args.ref), args.sheet)
              : args.action === 'trace'
                ? await consulta.rastrear(pedir('ref', args.ref), args.sheet, args.depth ?? 3)
                : args.action === 'dependents'
                  ? consulta.quienUsa(pedir('ref', args.ref), args.sheet)
                  : args.action === 'find'
                    ? consulta.buscar(pedir('query', args.query))
                    : consulta.hojaEntera(pedir('sheet', args.sheet));

          // Qué se consultó viaja con el resultado: el chat lo muestra en su renglón.
          return { fileName, action: args.action, ref: args.ref, sheet: args.sheet, query: args.query, result: resultado };
        });
      }
    }),

    search_document: tool({
      description:
        'Search the text of the course source documents for the passages about a topic, instead of reading whole sources — or, when a document is attached to this chat, search that document. Each course-source passage comes with every source that contains it and the line where it starts. Use it BEFORE read_source: to find which sources carry a lesson (pass exactly those to write_lesson), or where in a source to read.',
      inputSchema: searchDocumentParam,
      execute: async (args) => {
        return executeAgentTool('search_document', { orgId, userId, courseId, args }, async () => {
          /**
           * Sin documento adjunto, busca en las fuentes del curso.
           *
           * Antes contestaba «no hay documento adjunto» y nada más. Medido: el
           * agente la llamó seis veces en una ronda, recibió seis veces esa
           * frase, y resolvió leyendo las fuentes enteras — 31 lecturas, sin
           * llegar nunca a las dos que tenían el tema. Ver `source-search.ts`.
           */
          if (!searchableDocumentId) {
            const fuentes = await documentosDelCurso().catch((error: unknown) => {
              console.error('[search_document] no se pudieron leer las fuentes del curso:', error);
              return [] as FuenteParaBuscar[];
            });

            if (fuentes.length === 0) {
              return {
                passages: [],
                note: 'This course has no source documents to search, and no document is attached to this chat.'
              };
            }

            const resultado = buscarEnFuentes({ fuentes, consulta: args.query, maxPasajes: args.limit });

            return {
              searched: 'course_sources',
              ...resultado,
              note:
                resultado.passages.length > 0
                  ? 'Each passage lists every source that contains it and the line where it starts there. sourcesWithMatches is ordered strongest first: a source whose best passage matches only two of your words usually mentions the topic in passing and does not carry it. To have a lesson written, pass write_lesson the sources whose passages actually cover it. To read around a passage, call read_source with its sourceId and offset = fromLine.'
                  : 'No passage in the course sources contains these words. Try other words (a synonym, fewer words), or tell the teacher the material does not cover this — do not read every source looking for it.'
            };
          }
          const results = await semanticSearchDocument({
            documentId: searchableDocumentId,
            query: args.query,
            limit: args.limit
          });
          return {
            fragments: results.map((r) => ({ content: r.content, relevance: Number((1 - r.distance).toFixed(3)) })),
            count: results.length
          };
        });
      }
    }),
    generate_image: tool({
      description:
        'Generate a real illustration (a raster picture) for a lesson and get back a permanent URL to embed with <img src="…">. Use it for what a diagram cannot show — a scene, an object, a place, an atmosphere, an analogy made visual. Do NOT use it for charts, flows, timelines, labelled structures or anything with data or text in it: those stay inline <svg>, which is sharper, editable, and free. Costs real money per call, so one image per lesson at most, and only where a picture genuinely teaches something.',
      inputSchema: generateImageParam,
      execute: async (args) => {
        return executeAgentTool('generate_image', { orgId, userId, courseId, args }, async () => {
          // La manija se resuelve ANTES de decidir: el tope es por LECCIÓN, y si
          // la misma lección llegara una vez como `S2.L3` y otra como id, el
          // contador las contaría como dos y pagaría dos imágenes.
          // `lessonId` es obligatorio: sin él la imagen no contaba para ninguna
          // lección y se salteaba el tope (medido: dos lecciones con dos
          // imágenes). El banner del curso es el único caso sin lección, y se
          // nombra como tal.
          const esBanner = args.lessonId.trim().toLowerCase() === IMAGEN_DEL_BANNER;
          const lessonId = esBanner ? undefined : await manijas.leccion(args.lessonId);
          const claveDeLaImagen = esBanner ? IMAGEN_DEL_BANNER : lessonId!;
          const yaGenerada = imagenesDeLaRonda.get(claveDeLaImagen);
          // Refused rather than thrown: an error would push the model to retry,
          // which is precisely what must not happen when the reason is spend.
          const decision = yaGenerada
            ? ({ generar: false, motivo: 'ya_tiene_imagen' } as const)
            : decidirSiGenerarImagen({
                lessonId,
                yaIlustradas: leccionesConImagen,
                generadasEnLaRonda: imagesGenerated
              });

          if (!decision.generar) {
            if (decision.motivo === 'ya_tiene_imagen' && yaGenerada && esBanner) {
              return {
                generated: false,
                alreadyGenerated: true,
                url: yaGenerada.url,
                html: yaGenerada.html,
                note: 'This round already generated the course banner (`url` above). Do not generate another: pass this `url` to update_course_landing_page as `imageUrl`.'
              };
            }

            if (decision.motivo === 'ya_tiene_imagen' && yaGenerada && lessonId) {
              // Se MIRA el cuerpo en vez de suponerlo: la negativa vieja decía
              // que la imagen ya estaba insertada, y no lo estaba.
              const enElCuerpo = await imagenEstaEnLaLeccion(lessonId, yaGenerada.url);

              return {
                generated: false,
                alreadyGenerated: true,
                url: yaGenerada.url,
                html: yaGenerada.html,
                inLessonBody: enElCuerpo,
                note: enElCuerpo
                  ? 'This round already generated the picture for it, and that <img> IS in the lesson body. One picture per lesson: do not generate another. If it is wrong, change it with replace_lesson_block; otherwise move on.'
                  : 'This round already generated the picture for it (`html` above), but it is NOT in the lesson body yet. Do not generate another: insert this `html` verbatim with replace_lesson_block or edit_lesson_content, then move on.'
              };
            }

            return {
              generated: false,
              note: `This round has already generated its limit of ${MAX_IMAGES_PER_ROUND} images. Continue without one — write the lesson, or draw an inline <svg> if the idea is structural. Do not call generate_image again this round.`
            };
          }

          if (lessonId) {
            await verifyLessonBelongsToCourse(lessonId, courseId);
          }

          // The organisation's look, read per call rather than per round: an
          // admin who changes the style mid-build should see it take effect on
          // the next image, not the next conversation.
          const style = await getOrgAiImageSettingsService(orgId).catch(() => null);

          const image = await generateLessonImage({
            subject: args.subject,
            courseId,
            lessonId,
            locale,
            aspectRatio: args.aspectRatio,
            styleReferenceUrl: style?.styleReferenceUrl,
            styleNote: style?.styleNote,
            orgId,
            userId
          });

          imagesGenerated += 1;
          if (lessonId) leccionesConImagen.add(lessonId);
          anotarCambio(
            registro,
            'ilustro',
            args.subject.slice(0, 60),
            lessonId ? { entidad: { tipo: 'Lesson', id: lessonId } } : {}
          );

          // Handed over ready to paste. The model is told never to invent an
          // <img>, so giving it the exact element removes the temptation to
          // improvise attributes the sanitizer would strip.
          const html = `<img src="${image.url}" alt="${escapeHtmlAttribute(args.alt)}" />`;
          imagenesDeLaRonda.set(claveDeLaImagen, { url: image.url, html });

          return {
            generated: true,
            url: image.url,
            html,
            remaining: MAX_IMAGES_PER_ROUND - imagesGenerated,
            note: esBanner
              ? 'Pass this `url` to update_course_landing_page as `imageUrl`.'
              : 'Insert the `html` above into the lesson body where the picture belongs. Use it verbatim — a different src will not load.'
          };
        });
      }
    }),

    // `update_course_todo_list` used to live here. It was the model's own build
    // checklist, and it asked for a bookkeeping call after every created item —
    // out of a 40-step round, roughly a third spent narrating instead of
    // building. The model sensibly stopped paying it, so the checklist read 1/32
    // while ten lessons already existed. Progress is now derived on the server
    // from the plan registry (buildPlanProgressAnchor), which cannot drift.

    /**
     * Buscar en lo que el curso YA dice.
     *
     * El constructor no tenía ninguna forma de hacerlo: para el contenido del
     * curso sólo existía «dame la lección entera». El tutor del alumno, en
     * cambio, tiene `search_course` con camino semántico Y respaldo literal
     * desde siempre — o sea que el agente que LEE el curso podía buscar y el
     * que lo EDITA no. Medido: 43 `get_lesson_content` sobre 13 lecciones en
     * una ronda, y 17 sobre 3 lecciones en otra.
     *
     * Literal PRIMERO y no semántico, porque el trabajo dominante del
     * constructor es «encontrá este texto para cambiarlo», y ahí la
     * coincidencia exacta es la respuesta correcta: devuelve la posición y el
     * `blockId`, que es lo que permite editar sin traer nada más. El semántico
     * entra sólo cuando el literal no encuentra nada, que es el caso «dónde
     * hablamos de esto».
     *
     * Un solo tool con los dos caminos y no dos tools con un modo: pedirle al
     * modelo que elija el modo es una decisión más para equivocarse, y la
     * respuesta correcta se puede deducir del resultado.
     */
    search_lessons: tool({
      description:
        'Search inside the lessons THIS COURSE already has, instead of fetching them one by one. Accents and capitalisation are ignored, so "mision" finds "misión". Each match gives you the lessonId, the blockId when the text sits in an addressable block, a readable snippet, and `textoExacto` — the surrounding text VERBATIM from the stored lesson. You can pass `textoExacto` straight to edit_lesson_content as oldString: for a find-and-replace across the course you do NOT need get_lesson_content at all. This searches the COURSE; search_document searches the attached source material.',
      inputSchema: searchLessonsParam,
      execute: async (args) => {
        return executeAgentTool('search_lessons', { orgId, userId, courseId, args }, async () => {
          const lecciones = await getCourseLessonContents(courseId, locale);
          const { coincidencias: literal, sinMostrar } = buscarEnLeccionesConResto({
            lecciones: lecciones.map((l) => ({
              id: l.id,
              title: l.title ?? '(untitled)',
              content: l.content ?? ''
            })),
            texto: args.query
          });

          if (literal.length > 0) {
            return {
              query: args.query,
              matchedBy: 'exact text' as const,
              matches: literal,
              // Lo que no entró se dice: tres párrafos de veinte no son «la
              // lección revisada». Ver `MAX_POR_LECCION`.
              ...(sinMostrar.length > 0
                ? {
                    notShown: sinMostrar.map((resto) => ({
                      lessonId: resto.lessonId,
                      title: resto.title,
                      moreMatches: resto.cantidad
                    })),
                    note: 'These are NOT all the matches: the lessons under `notShown` have more that did not fit. Do not conclude a lesson is fine from the matches shown — search a longer, more specific phrase, or locate the whole statement with find_statements_in_course.'
                  }
                : {})
            };
          }

          // Nada literal: quizá lo que se busca está dicho con otras palabras.
          // Sin `blockId` porque un fragmento del índice vectorial no sabe de
          // qué bloque salió; para editar hay que abrir esa lección.
          const titulos = new Map(lecciones.map((l) => [l.id, l.title ?? '(untitled)']));
          const semantico = await semanticSearchCourse({
            courseId,
            query: args.query,
            locale,
            limit: 6
          }).catch((error) => {
            console.warn('[search_lessons] la búsqueda semántica falló, se devuelve sólo el literal:', error);
            return [];
          });

          if (semantico.length === 0) {
            return {
              query: args.query,
              matches: [],
              note: 'Nothing in this course says that, literally or by meaning. If you expected it to be there, it is not — do not assume otherwise.'
            };
          }

          return {
            query: args.query,
            matchedBy: 'meaning' as const,
            note: 'No lesson contains those exact words. These are the passages closest in meaning — they have no blockId, so open the lesson to edit.',
            matches: semantico.map((s) => ({
              lessonId: s.lessonId,
              title: titulos.get(s.lessonId) ?? '(untitled)',
              fragmento: s.content.slice(0, 240)
            }))
          };
        });
      }
    }),

    /**
     * Dónde dice el curso cada frase, buscada ENTERA y por significado.
     *
     * `search_lessons` busca las palabras exactas que el modelo elige, y elegir
     * la palabra es justo lo que falla cuando la docente dice la frase con sus
     * palabras y la lección con otras. Acá el servidor compara cada frase
     * contra cada bloque de cada lección. Ver `ubicar-frases.ts`.
     *
     * Lo que ubica queda anotado para esta ronda: `generate_course_plan` niega
     * un plan de cambios que no nombre la lección donde quedó cada frase.
     */
    find_statements_in_course: tool({
      description:
        'Find WHERE in this course each of several statements is said, comparing every statement WHOLE and by meaning against every paragraph, table and diagram of every lesson. Use it when the teacher points at things the course says (to check them or to have them corrected): send ALL the statements in ONE call, each one complete — never a keyword. For each statement you get the passages closest in meaning, most similar first, with the lesson handle and the blockId to edit. A passage is the CLOSEST one, not a proof: read it and decide whether it really says the statement. This searches the COURSE lessons; search_document searches the source material.',
      inputSchema: findStatementsParam,
      execute: async (args) => {
        return executeAgentTool('find_statements_in_course', { orgId, userId, courseId, args }, async () => {
          const [contenidos, mapa] = await Promise.all([
            getCourseLessonContents(courseId, locale),
            manijas.mapa()
          ]);
          const ubicadas = await ubicarFrases({
            frases: args.statements,
            lecciones: contenidos.map((l) => ({ id: l.id, title: l.title ?? '(untitled)', content: l.content ?? '' })),
            incrustar: incrustarTextos
          });

          // No poder buscar no es «el curso no lo dice»: se dice, con la salida.
          if (!ubicadas) {
            throw new Error(
              'Searching the course by meaning is unavailable right now, so NOTHING was located. Do not tell the teacher the course does not say these statements. Use search_lessons with a distinctive phrase from each statement instead, one statement at a time, and check every one of them.'
            );
          }

          for (const frase of ubicadas) frasesUbicadasEnLaRonda.set(frase.statement, frase);

          return {
            statements: ubicadas.map((frase) => ({
              statement: frase.statement,
              passages: frase.passages.map((pasaje) => ({
                lesson: manijaDe(mapa, pasaje.lessonId),
                lessonId: pasaje.lessonId,
                title: pasaje.title,
                ...(pasaje.blockId ? { blockId: pasaje.blockId } : {}),
                text: pasaje.text,
                similarity: pasaje.similarity
              }))
            })),
            note: "For each statement, the first passage is the closest in the whole course. If you propose a change plan now, it needs one item for the lesson of EACH statement's first passage: an `edit` when the passage says what has to be corrected, or `skip: true` with the reason in `changes` when you read it and it does not actually say the statement (the teacher sees it as left as is). The server refuses a plan that leaves one out."
          };
        });
      }
    }),

    get_course_structure: tool({
      description:
        'Get the full course structure as a tree: every section, lesson and exercise with its HANDLE (S2, S2.L3, S2.E1) and its id. Pass the handle to any tool that asks for a sectionId, lessonId or exerciseId. The courseId is automatically set — do not pass it.',
      inputSchema: emptyParam,
      execute: async () => {
        return executeAgentTool('get_course_structure', { orgId, userId, courseId }, async () => {
          // Se relee siempre: esto es lo que el modelo va a usar para nombrar
          // piezas durante el resto de la ronda, así que no puede salir de un
          // mapa cacheado antes de las últimas creaciones.
          manijas.invalidar();

          return describirCurso(await manijas.mapa());
        });
      }
    }),

    get_lesson_content: tool({
      description:
        'Get the HTML content of a specific lesson in this course. The response also lists the addressable blocks — use a blockId with replace_lesson_block to change one of them. A diagram is a block like any other: it shows up as "[diagram: …]" with its own blockId, and that is how you change it.',
      inputSchema: lessonReadParam,
      execute: async (args) => {
        return executeAgentTool('get_lesson_content', { orgId, userId, courseId, args }, async () => {
          const lessonId = await manijas.leccion(args.lessonId);
          await verifyLessonBelongsToCourse(lessonId, courseId);
          const lesson = await getLesson(lessonId);
          const lessonWithLangs = lesson as {
            id: string;
            title: string;
            lessonLanguages?: Array<{ locale: string; content: string | null }>;
          };
          const langContent = lessonWithLangs.lessonLanguages?.find((ll) => ll.locale === locale);
          const guardado = langContent?.content || null;
          // Una lección escrita antes de los ids se estampa acá, en su primera
          // lectura, y recién entonces se listan sus bloques: si no, el diagrama
          // que el modelo tiene que corregir no aparece en la lista y no hay
          // forma de nombrarlo. Ver `asegurarIdsDeBloque`.
          const content = guardado ? await asegurarIdsDeBloque(lessonId, guardado) : null;
          // The ids are already in the HTML above; listing them separately saves
          // the model from parsing them out, and is cheap — id plus a short
          // preview, not the block bodies again.
          const blocks = content ? summarizeLessonBlocks(content) : [];

          return {
            id: lesson.id,
            title: lesson.title,
            content,
            locale,
            ...(blocks.length > 0 ? { blocks } : {})
          };
        });
      }
    }),

    read_lessons: tool({
      description:
        'Read the text of up to 12 lessons of this course at once, as plain text: no HTML, diagram labels kept as [diagram: …]. Use it to check what other lessons already cover, and to copy the `evidence` sentence when the teacher dictates questions for create_exercise / add_questions. You do NOT need it before write_questions: that writer reads the lessons itself. To EDIT a lesson use get_lesson_content instead: it returns the HTML and the block ids.',
      inputSchema: readLessonsParam,
      execute: async (args) => {
        return executeAgentTool('read_lessons', { orgId, userId, courseId, args }, async () => {
          const items = await getCourseContentItems(courseId);
          const lessons: Array<{ id: string; title: string | null; text: string }> = [];
          const noEncontradas: string[] = [];
          const recortadas: string[] = [];
          let usados = 0;

          for (const valor of [...new Set(args.lessonIds)]) {
            // Una manija que no existe no corta la lectura entera: se anota como
            // no encontrada, igual que un id que no es de este curso. Cortar por
            // una sola haría que el modelo repitiera las once que sí estaban.
            //
            // Sólo ESA falla se traga: si lo que se cayó fue la base, la lectura
            // tiene que fallar fuerte y no informar que el curso no las tiene.
            const id = await manijas.leccion(valor).catch((error: unknown) => {
              if (error instanceof ManijaDesconocida) return null;

              throw error;
            });
            const item = id ? items.find((i) => i.id === id && String(i.type).toLowerCase() === 'lesson') : undefined;

            if (!id || !item) {
              noEncontradas.push(valor);
              continue;
            }

            const lesson = (await getLesson(id)) as {
              lessonLanguages?: Array<{ locale: string; content: string | null }>;
            };
            const html = lesson.lessonLanguages?.find((ll) => ll.locale === locale)?.content ?? '';
            let texto = html ? textoDeLeccion(html) : '';
            const lugar = MAX_LECTURA_LECCIONES_CHARS - usados;
            const recortada = texto.length > lugar;

            if (recortada) {
              texto = `${texto.slice(0, Math.max(0, lugar))} […]`;
              recortadas.push(item.title ?? id);
            }

            usados += texto.length;

            lessons.push({ id, title: item.title, text: texto || '(This lesson has no content yet.)' });
          }

          return {
            count: lessons.length,
            lessons,
            ...(noEncontradas.length > 0
              ? {
                  notFound: noEncontradas,
                  note: 'These are not lessons of this course. Use the handles from get_course_structure (for example S2.L3) — never invent a handle or an id.'
                }
              : {}),
            ...(recortadas.length > 0
              ? {
                  truncated: recortadas,
                  truncatedNote: 'The read budget ran out and these lessons were cut. Read them again in a separate call.'
                }
              : {})
          };
        });
      }
    }),

    get_exercise_details: tool({
      description:
        'Get an exercise with sections, questions, and answer options from this course. Each sections entry has an id — use it with update_exercise_section to change that question block title or description.',
      inputSchema: exerciseReadParam,
      execute: async (args) => {
        return executeAgentTool('get_exercise_details', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          await verifyExerciseBelongsToCourse(exerciseId, courseId);
          return getExercise(exerciseId);
        });
      }
    }),

    create_section: tool({
      description: 'Create a new section in this course.',
      inputSchema: createSectionParam,
      execute: async (args) => {
        return executeAgentTool('create_section', { orgId, userId, courseId, args }, async () => {
          const boundId = await findBoundEntity(args.planKey, 'section');

          if (boundId) {
            const existing = (await listCourseSections(courseId)).find((s) => s.id === boundId);
            return {
              id: boundId,
              handle: await manijas.manijaDe(boundId),
              title: existing?.title ?? args.title,
              order: existing?.order ?? args.order,
              reused: true,
              note: 'This plan item was already built. Reusing the existing section instead of creating a duplicate.'
            };
          }

          // Sin atadura —una conversación nueva sobre un curso ya construido—,
          // lo único que evita duplicar es mirar el curso. Ver pieza-existente.ts.
          const equivalente = seccionEquivalente(await listCourseSections(courseId), args.title);

          if (equivalente) {
            await recordBinding(args.planKey, equivalente.id);
            return {
              id: equivalente.id,
              handle: await manijas.manijaDe(equivalente.id),
              title: equivalente.title,
              order: equivalente.order,
              reused: true,
              note: `This course already has this section ("${equivalente.title}"). Reusing it instead of creating a duplicate: build this plan section's lessons and exercises inside it.`
            };
          }

          /**
           * Insertar, no encimar.
           *
           * Medido el 2026-09-22: el modelo pidió una sección nueva con
           * `order: 2`, que era el del examen final, y el servidor la creó
           * igual. El curso quedó con dos secciones en la posición 2 y las
           * manijas —que son POSICIONALES— pasaron a depender del desempate:
           * `S3` podía ser cualquiera de las dos.
           *
           * El modelo no puede resolverlo solo porque no siempre sabe qué hay
           * en cada posición, y pedirle que lea la estructura antes de cada
           * alta es un paso más para un dato que el servidor tiene delante. Así
           * que corre a las que estorban, de mayor a menor para no chocar con
           * una posición ocupada en el camino, y lo dice en el resultado.
           */
          const existentes = await listCourseSections(courseId);
          const corridas = existentes
            .filter((s) => typeof s.order === 'number' && s.order >= args.order)
            .sort((a, b) => (b.order ?? 0) - (a.order ?? 0));

          for (const aCorrer of corridas) {
            await updateCourseSectionService(aCorrer.id, { order: (aCorrer.order ?? 0) + 1 });
          }

          const section = await createCourseSection(courseId, { title: args.title, courseId, order: args.order });
          // Una sección más cambia el mapa: la nueva no tiene manija todavía y
          // las que van detrás pueden haberse corrido.
          manijas.invalidar();
          await recordBinding(args.planKey, section.id);
          anotarCambio(registro, 'creo', section.title ?? args.title, { entidad: { tipo: 'Section', id: section.id } });
          return {
            id: section.id,
            handle: await manijas.manijaDe(section.id),
            title: section.title,
            order: section.order,
            ...(corridas.length > 0
              ? { note: `Inserted at position ${args.order}; later sections were shifted.` }
              : {})
          };
        });
      }
    }),

    update_section: tool({
      description:
        'Update metadata for an existing section in this course. Use this to rename a section or change its order instead of creating a new section.',
      inputSchema: updateSectionParam,
      execute: async (args) => {
        return executeAgentTool('update_section', { orgId, userId, courseId, args }, async () => {
          const sectionId = await manijas.seccion(args.sectionId);
          await verifySectionBelongsToCourse(sectionId, courseId);
          const section = await updateCourseSectionService(sectionId, {
            ...(args.title !== undefined ? { title: args.title } : {}),
            ...(args.order !== undefined ? { order: args.order } : {})
          });

          // Cambiarle el `order` a una sección reordena el curso, y las manijas
          // son posicionales. Renombrarla no mueve a nadie.
          if (args.order !== undefined) manijas.invalidar();

          // Faltaba: renombrar o mover una sección no dejaba renglón en el
          // resumen de la ronda ni fila en la auditoría.
          anotarCambio(registro, 'edito', section.title ?? args.title ?? '', {
            entidad: { tipo: 'Section', id: section.id }
          });

          return {
            id: section.id,
            title: section.title,
            updated: true,
            ...(args.order !== undefined
              ? { note: 'Handles changed: call get_course_structure before using one.' }
              : {})
          };
        });
      }
    }),

    create_lesson: tool({
      description:
        'Create a new lesson within a section of this course, optionally writing its content in the SAME call by passing `content`. While building an approved plan, write lessons with write_lesson instead: it keeps the lesson HTML out of your context. Use create_lesson with `content` for a lesson you write yourself — a one-off, or the fallback when write_lesson fails. Creating a lesson empty and filling it with a follow-up update_lesson_content costs an extra round trip for nothing.',
      inputSchema: createLessonParam,
      execute: async (args) => {
        return executeAgentTool('create_lesson', { orgId, userId, courseId, args }, async () => {
          // Escribir un curso entero sin plan aprobado: se rechaza, no se
          // corrige después. Devuelto como resultado y no lanzado, para que el
          // modelo lea el motivo y llame a `generate_course_plan` en la misma
          // ronda en vez de reintentar lo mismo.
          if (!isBuilding && args.content && leccionesEscritasSinPlan >= MAX_LECCIONES_SIN_PLAN) {
            return {
              created: false,
              note:
                `Ya escribiste ${MAX_LECCIONES_SIN_PLAN} lecciones en esta ronda sin un plan aprobado. ` +
                'Escribir una sección o un curso entero va por el plan: llamá a generate_course_plan con lo que falta, ' +
                'declarando para cada lección de qué fuente sale, y esperá a que el docente lo apruebe. ' +
                'Así ve la forma antes de que se escriba, y cada lección queda atada a su material.'
            };
          }

          const leccion = await crearOReusarLeccion(args);

          if (leccion.yaEscritaPorOtro) return leccionYaEscrita(leccion);

          // Una lección recién creada no puede estar en la orden de trabajo:
          // esto sólo muerde cuando `crearOReusarLeccion` reusó una existente,
          // que es justo por donde una reescritura se colaría sin nombrarse.
          if (args.content) negarReescrituraBajoOrden(leccion.id, 'create_lesson');

          const handle = await manijas.manijaDe(leccion.id);

          if (leccion.reused) {
            // A retry after an interrupted round lands here. It still carries the
            // body, and the lesson it belongs to may well be empty — so write it
            // rather than returning early and stranding the content.
            const written = args.content
              ? await writeLessonBody({
                  registro,
                  lessonId: leccion.id,
                  lessonTitle: leccion.title,
                  content: args.content,
                  isBuilding,
                  verificarFundamento,
                  avisosDeFundamento,
                  cargarFuentesDelCurso,
                  cargarAmpliacion: () =>
                    referenciasAmpliadas({ titulos: [leccion.title], planKey: args.planKey, conCurso: false })
                })
              : null;

            return {
              id: leccion.id,
              handle,
              title: leccion.title,
              order: leccion.order,
              reused: true,
              ...(written
                ? {
                    contentWritten: true,
                    contentLength: written.normalizedContent.length,
                    ...avisoDeReemplazo(written.reemplazo),
                    ...contentWarningFields(written)
                  }
                : {
                    note: 'This plan item was already built. Reusing the existing lesson — write its content with update_lesson_content instead of creating a duplicate.'
                  })
            };
          }

          if (!args.content) {
            return { id: leccion.id, handle, title: leccion.title, order: leccion.order };
          }

          if (!isBuilding) leccionesEscritasSinPlan += 1;

          const written = await writeLessonBody({
            registro,
            lessonId: leccion.id,
            lessonTitle: leccion.title,
            content: args.content,
            isBuilding,
            verificarFundamento,
            avisosDeFundamento,
            cargarFuentesDelCurso,
            cargarAmpliacion: () =>
              referenciasAmpliadas({ titulos: [leccion.title], planKey: args.planKey, conCurso: false })
          });

          return {
            id: leccion.id,
            handle,
            title: leccion.title,
            order: leccion.order,
            locale,
            contentWritten: true,
            contentLength: written.normalizedContent.length,
            ...contentWarningFields(written)
          };
        });
      }
    }),

    write_lesson: tool({
      description:
        'Write ONE lesson through a dedicated writer that sees only the brief for this lesson, the course outline and the sources you list. This is how a whole lesson gets written or rewritten from the course material — every lesson of an approved plan, and any single lesson the teacher asks you to write or rewrite in chat. You send a short brief plus the sources that carry it — never the lesson HTML — so your own context stays small. Pass sectionId + title + order + planKey to create a lesson, or lessonId to rewrite one. The result carries the same checks as any saved lesson (diagrams, formulas, and grounding against exactly the sources the writer saw) and, when there is one, a writerNote about what the writer could not cover: pass that note on to the teacher. Names and numbers the sources do not carry are settled by the writer itself (marked as its own example, or kept as general knowledge) and listed in the lesson report: do not edit the lesson for them.',
      inputSchema: writeLessonParam,
      execute: async (args) => {
        return executeAgentTool('write_lesson', { orgId, userId, courseId, args }, async () => {
          if (!escribirLeccion) {
            throw new Error(
              'The lesson writer is unavailable on this turn. Write the lesson yourself with create_lesson + content.'
            );
          }

          let leccion: { id: string; title: string; order: number | null | undefined; reused: boolean };

          if (args.lessonId) {
            const lessonId = await manijas.leccion(args.lessonId);
            await verifyLessonBelongsToCourse(lessonId, courseId);
            // Antes de gastar la llamada al escritor: bajo una orden de edición
            // esta reescritura no se va a guardar, así que tampoco se paga.
            negarReescrituraBajoOrden(lessonId, 'write_lesson');
            const existente = await getLesson(lessonId);
            await confirmarQueLeccionEs(existente);
            leccion = { id: lessonId, title: existente.title, order: existente.order, reused: false };
          } else if (args.sectionId && args.title && args.order !== undefined) {
            const encontrada = await crearOReusarLeccion({
              sectionId: args.sectionId,
              title: args.title,
              order: args.order,
              planKey: args.planKey
            });

            // Sin esto, el escritor reescribiría una lección que otro ya escribió.
            if (encontrada.yaEscritaPorOtro) return leccionYaEscrita(encontrada);

            leccion = encontrada;
          } else {
            throw new Error('Pass lessonId to rewrite a lesson, or sectionId + title + order to create one.');
          }

          // Lo que ya tiene escrito, si algo. Al reescribir, el escritor tiene
          // que conservar lo que la consigna no pide cambiar —y las imágenes—;
          // en un reintento, no tirar lo que ya había quedado guardado.
          const actual = (await getLesson(leccion.id).catch(() => null)) as {
            lessonLanguages?: Array<{ locale: string; content: string | null }>;
          } | null;
          const contenidoActual = actual?.lessonLanguages?.find((ll) => ll.locale === locale)?.content || undefined;

          let escrito;

          try {
            escrito = await escribirLeccion({
              lessonTitle: leccion.title,
              brief: args.brief,
              locale,
              sources: args.sources,
              contenidoActual
            });
          } catch (error) {
            const motivo = error instanceof Error ? error.message : String(error);
            const estado = contenidoActual ? 'keeps its previous content' : 'exists but is still empty';

            throw new Error(
              `The writer could not write "${leccion.title}": ${motivo} The lesson ${estado}. Retry write_lesson once; if it fails again, write it yourself with update_lesson_content.`
            );
          }

          /**
           * El escritor se nego: el material no sostiene esta leccion.
           *
           * La leccion queda PENDIENTE — creada y vacia, en su lugar del plan —
           * y no se rellena con nada. Un hueco declarado lo llena el docente
           * subiendo lo que falta; uno tapado con parrafos verosimiles no lo ve
           * nadie, y es como se construyo una seccion entera sobre un
           * organigrama que el agente nunca habia leido.
           *
           * Se devuelve como resultado y no como error a proposito: un error
           * invita a reintentar, y reintentar contra el mismo material vacio
           * termina en el relleno que esto vino a evitar.
           */
          if ('faltaMaterial' in escrito) {
            return {
              id: leccion.id,
              handle: await manijas.manijaDe(leccion.id),
              lessonId: leccion.id,
              title: leccion.title,
              order: leccion.order,
              locale,
              contentWritten: false,
              pendingForLackOfMaterial: escrito.faltaMaterial,
              sourcesUsed: escrito.fuentesUsadas,
              ...(escrito.fuentesNoEncontradas.length > 0 ? { sourcesNotFound: escrito.fuentesNoEncontradas } : {}),
              note:
                'The lesson was left empty on purpose. Do NOT write it yourself and do NOT retry: tell the teacher, ' +
                'in the course language, what material this lesson needs so they can add it. Move on to the next item.'
            };
          }

          /**
           * Dónde más buscar un dato que no está en las fuentes de la lección:
           * el pedido de la docente, el ítem del plan y el resto del curso.
           * Una sola carga por lección, y sólo si algún dato hace falta.
           */
          let ampliacionPromesa: Promise<ReferenciasAmpliadas> | null = null;
          const cargarAmpliacion = () =>
            (ampliacionPromesa ??= referenciasAmpliadas({
              titulos: [leccion.title, args.title],
              planKey: args.planKey,
              conCurso: true
            }));

          const guardar = (
            contenido: string,
            material: FuenteVista[],
            nota?: string,
            extra: {
              fundamentoPrevio?: ResultadoDeFundamento;
              parche?: Parameters<typeof writeLessonBody>[0]['parche'];
            } = {}
          ) =>
            writeLessonBody({
              // El guardado del parche sólo agrega marcas a la lección que ya se
              // anotó como escrita: anotarlo otra vez decía «Escribió X (2 veces)».
              registro: extra.parche ? undefined : registro,
              lessonId: leccion.id,
              lessonTitle: leccion.title,
              content: contenido,
              // El escritor es un paso de construcción por naturaleza, en cualquier
              // fase: el texto no lo dictó el docente, lo redactó un modelo a
              // partir de fuentes. Así que corren los chequeos de construcción,
              // fundamento incluido — contra lo que el escritor tuvo delante.
              isBuilding: true,
              verificarFundamento,
              avisosDeFundamento,
              fuentesDeLaLeccion: material,
              cargarAmpliacion,
              notaDelEscritor: nota,
              ...extra
            });

          /**
           * Si lo que pierde piezas es la PRIMERA versión, el que se equivocó
           * es el escritor, y hay que decirlo así.
           *
           * El aviso genérico de `alcance: 'lesson'` termina en «Do NOT rewrite
           * the whole lesson for this», que bajo una orden `rewrite` del plan
           * contradice la orden: `update_lesson_content` está negado por
           * `negarReescrituraBajoOrden`, y reintentar `write_lesson` vuelve a
           * llamar al MISMO escritor con el MISMO brief. El constructor se
           * queda sin ninguna jugada legal, y lo único que puede hacer con eso
           * es dar vueltas. Así que el mensaje nombra al escritor, lo que se
           * perdió, y las dos salidas reales.
           */
          let written: Awaited<ReturnType<typeof guardar>>;

          try {
            written = await guardar(escrito.html, escrito.material, escrito.nota);
          } catch (error) {
            if (!(error instanceof PerdidaEstructural)) throw error;

            throw new Error(
              `The writer's version of "${leccion.title}" drops ${error.resumen} the saved lesson has, so nothing was ` +
                'saved and the lesson keeps its current content. Call write_lesson again with a brief that names them ' +
                '("keep the existing table and diagram; change only …"). If the teacher really wants one of them gone, ' +
                'delete it first with replace_lesson_block (its blockId, html: "") and then call write_lesson again.'
            );
          }

          // El de la PRIMERA vez que se guardó: en el rebote y en el parche, lo que
          // hay es lo que esta misma llamada acaba de escribir.
          const { reemplazo } = written;

          /**
           * El rebote por AVISOS DEL JUEZ: vuelve el escritor, UNA vez, y su
           * corrección pasa por una guardia.
           *
           * Quien tiene el material delante es él, no el constructor: devolverle
           * una afirmación sin respaldo al constructor lo pone a arreglar una
           * lección que nunca leyó. Una vez y no hasta que quede limpio: un
           * tercer intento es otra llamada de escritor entera por un aviso que
           * el docente ve en el informe.
           *
           * Pero una corrección de la lección entera puede tocar lo que nadie
           * pidió. Medido el 2026-09-29: una lista de pestañas borrada entera por
           * un solo dato señalado, cifras pasadas al formato de la fuente, el
           * contexto de la docente reescrito. Así que la segunda versión se
           * compara con la primera (`guardiaDelRebote`) y se tira si cambió un
           * bloque que el juez no señaló o se llevó un dato que está en el
           * pedido o en otra fuente del curso.
           *
           * Los nombres y números sin respaldo YA NO disparan esto: van por el
           * parche de más abajo, que no puede tocar el texto.
           */
          let writerRetried = false;
          /**
           * La segunda versión se descartó, y por qué.
           *
           * Acá NO se puede negar la escritura y devolver el error, porque ya
           * hay una primera versión guardada. Negar de verdad es dejar la
           * lección con los avisos de la primera —que es lo correcto— y eso es
           * justamente lo que pasa: la segunda se tira y la primera se queda.
           */
          let reboteDescartado: string | undefined;
          /**
           * Por QUÉ rebotó: entero en el log —para poder contarlo sobre una
           * corrida— y recortado en el resultado, que es el informe de la ronda.
           * El log se recortaba también, y así la investigación del 2026-09-29
           * atribuyó causas leyendo tres de cinco hallazgos.
           */
          let motivoDelRebote: string | undefined;

          if (written.fundamento.estado === 'ok' && written.groundingWarnings.length > 0) {
            const citas =
              written.fundamento.afirmaciones && written.fundamento.afirmaciones.length > 0
                ? written.fundamento.afirmaciones.map((afirmacion) => afirmacion.cita)
                : citasDeLosAvisos(written.groundingWarnings);
            const motivo = (
              citas.length > 0 ? citas.map((cita) => `«${cita}»`) : written.groundingWarnings
            ).join(' | ');

            motivoDelRebote = recortarMotivo(motivo);
            console.log(`[write_lesson] rebote por el juez «${leccion.title}»: ${motivo.replace(/\s+/g, ' ')}`);

            const reintento = await escribirLeccion({
              lessonTitle: leccion.title,
              brief: `${args.brief}\n\n${briefDelRebote(written.fundamento)}`,
              locale,
              sources: args.sources,
              // Lo recién escrito, para que corrija en vez de empezar de nuevo.
              contenidoActual: written.normalizedContent
            }).catch((error) => {
              // Falla abierto: la primera versión ya está guardada y sus avisos
              // vuelven igual. Perder la lección por no poder pulirla sería
              // cambiar un defecto chico por uno grande.
              console.error('[write_lesson] el rebote al escritor falló:', error);
              return null;
            });

            // Una negativa acá no deja la lección vacía: ya hay una versión
            // guardada, y borrarla porque el segundo intento se arrepintió
            // sería peor que quedarse con la que tiene avisos.
            if (reintento && !('faltaMaterial' in reintento)) {
              // Lo que no puede desaparecer: los datos de la primera versión que
              // están en el pedido, el plan u otra fuente del curso.
              const ampliacion = await cargarAmpliacion().catch(() => undefined);
              const protegidos = ampliacion
                ? verificarTokens({
                    texto: textoParaTokens(quitarPasajesMarcados(written.normalizedContent)),
                    textoCompleto: textoParaTokens(written.normalizedContent),
                    fuentes: escrito.material,
                    ampliacion,
                    tope: Infinity
                  })
                    .filter((hallazgo) => hallazgo.respaldo)
                    .map((hallazgo) => hallazgo.valor)
                : [];
              const veredicto = guardiaDelRebote({
                antes: written.normalizedContent,
                despues: normalizarCuerpo(reintento.html, leccion.title),
                citas,
                protegidos
              });

              if (!veredicto.conservar) {
                reboteDescartado = `the second version was discarded: ${veredicto.motivo}`;
                console.log(`[write_lesson] rebote descartado «${leccion.title}»: ${veredicto.motivo}`);
              } else {
                try {
                  // Se guarda ANTES de adoptar la versión nueva: si la guardia
                  // de conservación la rechaza, `escrito` tiene que seguir
                  // siendo la primera, que es la que quedó en la base. Y si la
                  // corrección sólo agregó marcas, el juez ya vio este texto.
                  const segunda = await guardar(
                    reintento.html,
                    reintento.material,
                    reintento.nota,
                    veredicto.soloMarcas ? { fundamentoPrevio: written.fundamento } : {}
                  );

                  escrito = reintento;
                  written = segunda;
                  writerRetried = true;
                } catch (error) {
                  if (!(error instanceof PerdidaEstructural)) throw error;

                  reboteDescartado = `the second version was discarded: it dropped ${error.resumen} the first one had`;
                  console.log(`[write_lesson] rebote descartado «${leccion.title}»: ${error.resumen}`);
                }
              }
            }
          }

          /**
           * El rebote por PARCHE: los nombres y números que no aparecen en
           * ningún lado —ni en las fuentes de la lección, ni en el resto del
           * curso, ni en el pedido de la docente, ni en el plan— vuelven al
           * escritor como una pregunta por bloque, y el servidor pone la marca
           * que él elija. El texto no se toca y el juez no se vuelve a llamar.
           * Ver `marcas-del-rebote.ts`, donde está lo que se midió.
           *
           * Sobre la versión que quedó guardada, sea la primera o la corregida.
           * Lo que quede después no vuelve al constructor como orden: va al
           * informe, para la docente (`NOTA_DATOS_PARA_LA_DOCENTE`).
           */
          const pendientes = written.tokenWarnings.filter(vaAlModelo);
          let tokenPatch: { marked: number; kept: number; left: number } | undefined;

          if (pendientes.length > 0) {
            // TODOS, sin recortar. Ver `motivoDelRebote`.
            console.log(
              `[write_lesson] datos sin respaldo «${leccion.title}»: ${pendientes.map((hallazgo) => `«${hallazgo.valor}»`).join(' | ')}`
            );

            const { bloques } = prepararParche(written.normalizedContent, pendientes);

            if (escribirLeccion.marcarTokens && bloques.length > 0) {
              // El marcador de la ronda no tira nunca, pero la garantía no
              // puede depender de eso: la lección ya está guardada, y un error
              // acá tumbaría la herramienta con la lección escrita.
              const decisiones = await escribirLeccion
                .marcarTokens({ lessonTitle: leccion.title, brief: args.brief, locale, bloques })
                .catch((error: unknown) => {
                  console.error(`[write_lesson] el parche de «${leccion.title}» falló:`, error);
                  return [];
                });
              const { html: marcado, aplicadas } = aplicarMarcas(
                written.normalizedContent,
                decisiones,
                bloques,
                locale
              );

              if (aplicadas.length > 0) {
                try {
                  written = await guardar(marcado, escrito.material, escrito.nota, {
                    fundamentoPrevio: written.fundamento,
                    parche: { decisiones: aplicadas, bloques }
                  });
                } catch (error) {
                  // Sólo se agregan atributos: perder una pieza acá sería un
                  // error de este código, no del escritor. Queda la versión
                  // que ya estaba guardada.
                  if (!(error instanceof PerdidaEstructural)) throw error;

                  console.error(`[write_lesson] el parche de «${leccion.title}» no se guardó: ${error.resumen}`);
                }

                tokenPatch = {
                  marked: aplicadas.filter((decision) => decision.accion !== 'mantener').length,
                  kept: aplicadas.filter((decision) => decision.accion === 'mantener').length,
                  left: written.tokenWarnings.filter(vaAlModelo).length
                };
              }
            }
          }

          return {
            id: leccion.id,
            handle: await manijas.manijaDe(leccion.id),
            lessonId: leccion.id,
            title: leccion.title,
            lessonTitle: leccion.title,
            order: leccion.order,
            locale,
            ...(leccion.reused ? { reused: true } : {}),
            contentWritten: true,
            ...avisoDeReemplazo(reemplazo),
            contentLength: written.normalizedContent.length,
            sourcesUsed: escrito.fuentesUsadas,
            ...(escrito.fuentesNoEncontradas.length > 0 ? { sourcesNotFound: escrito.fuentesNoEncontradas } : {}),
            ...(escrito.recortadas.length > 0 ? { sourcesTruncated: escrito.recortadas } : {}),
            ...(escrito.nota ? { writerNote: escrito.nota } : {}),
            ...(writerRetried ? { writerRetried: true, writerRetryReason: motivoDelRebote } : {}),
            ...(reboteDescartado ? { writerRetried: false, writerRetryReason: reboteDescartado } : {}),
            ...(tokenPatch ? { tokenPatch } : {}),
            ...contentWarningFields({ ...written, datosSoloAlInforme: true })
          };
        });
      }
    }),

    update_lesson: tool({
      description:
        'Update metadata for an existing lesson in this course. Use this to rename, move, reorder, schedule, or change visibility/unlock settings instead of creating a new lesson.',
      inputSchema: updateLessonParam,
      execute: async (args) => {
        return executeAgentTool('update_lesson', { orgId, userId, courseId, args }, async () => {
          const sectionId = args.sectionId ? await manijas.seccion(args.sectionId) : undefined;
          const lessonId = await manijas.leccion(args.lessonId);

          if (sectionId) {
            await verifySectionBelongsToCourse(sectionId, courseId);
          }

          await verifyLessonBelongsToCourse(lessonId, courseId);
          const lesson = await updateLessonService(lessonId, {
            ...(args.title !== undefined ? { title: args.title } : {}),
            ...(sectionId !== undefined ? { sectionId } : {}),
            ...(args.order !== undefined ? { order: args.order } : {}),
            ...(args.lessonAt !== undefined ? { lessonAt: args.lessonAt } : {}),
            ...(args.callUrl !== undefined ? { callUrl: args.callUrl } : {}),
            ...(args.isUnlocked !== undefined ? { isUnlocked: args.isUnlocked } : {}),
            ...(args.public !== undefined ? { public: args.public } : {})
          });

          // Mover una lección de sección o cambiarle el orden la corre de lugar,
          // y con ella las manijas de sus hermanas.
          const movida = sectionId !== undefined || args.order !== undefined;

          if (movida) manijas.invalidar();

          return {
            id: lesson.id,
            title: lesson.title,
            updated: true,
            ...(movida ? { note: 'Handles changed: call get_course_structure before using one.' } : {})
          };
        });
      }
    }),

    update_lesson_content: tool({
      description:
        'Update the text content of a lesson in this course. Replaces full lesson HTML. For lesson HTML, put only the lesson body in the content. Do not include the lesson title. Do not use h1 or h2 anywhere in lesson HTML. Start headings at h3 because that is the highest heading level allowed in lesson content. To write or rewrite a whole lesson from the course material, use write_lesson instead: it writes against the sources and its result is checked against them. Use this tool for text the teacher dictated or pasted, or when write_lesson has failed twice.',
      inputSchema: updateContentParam,
      execute: async (args) => {
        return executeAgentTool('update_lesson_content', { orgId, userId, courseId, args }, async () => {
          const lessonId = await manijas.leccion(args.lessonId);
          await verifyLessonBelongsToCourse(lessonId, courseId);
          negarReescrituraBajoOrden(lessonId, 'update_lesson_content');
          const lesson = await getLesson(lessonId);
          await confirmarQueLeccionEs(lesson);

          const written = await writeLessonBody({
            registro,
            lessonId,
            lessonTitle: lesson.title,
            content: args.content,
            isBuilding,
            verificarFundamento,
            avisosDeFundamento,
            // Nadie dice con qué fuentes se escribió este cuerpo: se contrasta
            // contra las del curso en vez de no contrastar.
            cargarFuentesDelCurso,
            // Y un texto que la docente dictó trae sus propias palabras: ésas no
            // son un invento aunque ninguna fuente las tenga.
            cargarAmpliacion: () => referenciasAmpliadas({ titulos: [lesson.title], conCurso: false })
          });

          return {
            lessonId,
            lessonTitle: lesson.title,
            locale,
            contentLength: written.normalizedContent.length,
            updated: true,
            ...avisoDeReemplazo(written.reemplazo),
            ...contentWarningFields(written)
          };
        });
      }
    }),

    replace_lesson_block: tool({
      description:
        'PREFERRED way to change part of a lesson: replace one block by its data-block-id, leaving the rest byte-for-byte untouched. Take the blockId from a search_lessons match (the direct route) or from the `blocks` list of get_lesson_content — never invent one. You only write the new block — you do NOT have to reproduce the old one. Pass the complete replacement including its outer tag (e.g. "<p>…</p>"), or an empty string to delete the block. A DIAGRAM has its own blockId too: to change one, replace it by that id with the new <svg> — never by adding a second diagram next to it. Your replacement must keep every element the old block had (marked examples, diagrams, images, tables, code blocks) or nothing is saved. If the lesson shows no ids (older content), call get_lesson_content: reading it gives every block an id.',
      inputSchema: replaceBlockParam,
      execute: async (args) => {
        return executeAgentTool('replace_lesson_block', { orgId, userId, courseId, args }, async () => {
          const lessonId = await manijas.leccion(args.lessonId);
          await verifyLessonBelongsToCourse(lessonId, courseId);
          const lesson = await getLesson(lessonId);
          const lessonWithLangs = lesson as {
            id: string;
            title: string;
            lessonLanguages?: Array<{ locale: string; content: string | null }>;
          };
          const current = lessonWithLangs.lessonLanguages?.find((ll) => ll.locale === locale)?.content ?? '';

          // Negado sin error, como las imágenes: un error empuja a reintentar,
          // que es justo el bucle. Ver `reemplazosPorBloque`.
          const claveDelBloque = `${lessonId}|${args.blockId}`;
          const pasosDelBloque = reemplazosPorBloque.get(claveDelBloque) ?? [];

          if (pasosDelBloque.length >= MAX_REEMPLAZOS_DEL_MISMO_BLOQUE) {
            return {
              lessonId,
              lessonTitle: lesson.title,
              blockId: args.blockId,
              updated: false,
              repeated: true,
              note:
                `You already replaced block ${args.blockId} of this lesson ${pasosDelBloque.length} times in this round ` +
                `(step${pasosDelBloque.length > 1 ? 's' : ''} ${pasosDelBloque.join(', ')}). It now holds what you last wrote. ` +
                'Move on to the next point of the request. If this block still needs something different, say so in your reply instead of replacing it again.'
            };
          }

          if (!current) {
            throw new Error(
              'This lesson has no content yet. Use write_lesson to write the initial content.'
            );
          }

          const block = findLessonBlock(current, args.blockId);

          if (!block) {
            const available = summarizeLessonBlocks(current);
            throw new Error(
              available.length === 0
                ? // Una lección anterior a los ids se estampa al leerla (ver
                  // `asegurarIdsDeBloque`), así que la salida es leerla, no
                  // `edit_lesson_content`: por ahí el modelo reconstruye un
                  // `<svg>` de memoria y no coincide con nada.
                  'This lesson has no addressable blocks yet (it predates block ids). Call get_lesson_content: it gives every block an id, a diagram included, and lists them. Then use one of those ids here.'
                : `No block with id "${args.blockId}". Call get_lesson_content and copy an id from its blocks list. Available: ${available.map((b) => b.blockId).join(', ')}.`
            );
          }

          if (/<h[12][\s>]/i.test(args.html)) {
            throw new Error(
              'The replacement must not contain <h1> or <h2>. Lesson headings start at <h3>. Adjust the heading level and retry.'
            );
          }

          // Los dos rieles de la edición por bloques, ANTES de tocar nada. Ver
          // `conservacion.ts` y `negarBloqueSuelto`.
          negarBloqueSuelto(args.html);
          negarDiagramaAlLado({ contenido: current, bloque: block, reemplazo: args.html });
          negarPerdidaEstructural({
            alcance: 'block',
            antes: block.html,
            despues: args.html,
            esBorrado: !args.html.trim()
          });

          const repaired = convertMarkdownMathToKatex(
            args.html.includes('<svg') ? repararDiagrama(args.html) : args.html
          );
          // An empty replacement deletes the block; there is no id left to keep.
          const replacement = repaired.trim() ? preserveBlockId(repaired, args.blockId) : '';
          const empalmado = replaceLessonBlock(current, block, replacement);

          if (empalmado === current) {
            throw new Error('The replacement produced no change (the new block is identical to the old one).');
          }

          // El reemplazo puede traer bloques NUEVOS al lado del que se pisó (un
          // párrafo partido en dos, una lista que se agrega): sin esto, nacen sin
          // id y no se pueden volver a editar por bloque. Ver `lesson-blocks.ts`.
          const updated = asignarIdsDeBloque(quitarDiagramasDuplicados(empalmado, lesson.title));

          await upsertLessonLanguageService(lessonId, {
            locale,
            content: updated
          });

          // Anotado despues de guardar: el registro dice lo que paso.
          anotarCambio(registro, 'edito', (lesson as { title?: string | null })?.title ?? lessonId, {
            entidad: { tipo: 'Lesson', id: lessonId }
          });
          reemplazosPorBloque.set(claveDelBloque, [...pasosDelBloque, _options?.presupuesto?.paso ?? 0]);

          // El informe que ve la docente, al día con lo que la lección dice
          // ahora. Ver `recalcularInforme`.
          await recalcularInforme({
            lessonId,
            lessonTitle: lesson.title,
            contenido: updated,
            informe: (lesson as { buildReport?: unknown }).buildReport
          });

          // Si esta lección quedó marcada —o el plan mandó cambiarla— se la
          // vuelve a mirar ENTERA: la afirmación que el aviso señalaba suele
          // vivir también fuera del bloque que se acaba de cambiar, y un bloque
          // nuevo es texto que nadie miró. Ver `revisarLeccionEditada`.
          const revision = await revisarLeccionEditada({
            lessonId,
            lessonTitle: lesson.title,
            contenido: updated
          });

          return {
            lessonId,
            lessonTitle: lesson.title,
            locale,
            blockId: args.blockId,
            deleted: replacement === '',
            contentLength: updated.length,
            updated: true,
            ...(revision.groundingResolved ? { groundingResolved: true } : {}),
            // Only inspect what this edit wrote — see the note in
            // edit_lesson_content about not sending the model after untouched
            // parts of the lesson. El fundamento es la excepción: ahí el recorte
            // era el defecto, y por eso `revision` mira la lección entera.
            ...contentWarningFields({
              svgWarnings: replacement.includes('<svg') ? validateSvgDiagram(replacement) : [],
              mathWarnings: validateLessonMath(replacement),
              groundingWarnings: revision.groundingWarnings,
              unsupportedTokens: revision.unsupportedTokens,
              groundingStatus: revision.groundingStatus,
              groundingReason: revision.groundingReason,
              camino: 'block'
            })
          };
        });
      }
    }),

    edit_lesson_content: tool({
      description:
        'FALLBACK for content with no block ids — prefer replace_lesson_block when the block you want has a data-block-id. Makes a TARGETED edit by find-and-replace: replaces one exact fragment of the lesson HTML, leaving the rest byte-for-byte untouched. Use this to fix or rewrite a single sentence, or to delete a fragment — NOT to write a lesson from scratch or rewrite the whole thing (use write_lesson for that). A DIAGRAM has its own blockId: change it with replace_lesson_block, never by pasting an <svg> here. oldString must be text you have VERBATIM from the server, never text you reconstructed from memory — either the `textoExacto` of a search_lessons match (the direct route: no other call needed) or a fragment copied from get_lesson_content. oldString must be unique in the lesson (include surrounding context) unless you pass replaceAll. Set newString to an empty string to delete the fragment.',
      inputSchema: editContentParam,
      execute: async (args) => {
        return executeAgentTool('edit_lesson_content', { orgId, userId, courseId, args }, async () => {
          const lessonId = await manijas.leccion(args.lessonId);
          await verifyLessonBelongsToCourse(lessonId, courseId);
          const lesson = await getLesson(lessonId);
          const lessonWithLangs = lesson as {
            id: string;
            title: string;
            lessonLanguages?: Array<{ locale: string; content: string | null }>;
          };
          const current = lessonWithLangs.lessonLanguages?.find((ll) => ll.locale === locale)?.content ?? '';

          if (!current) {
            throw new Error(
              'This lesson has no content yet. Use write_lesson to write the initial content instead of edit_lesson_content.'
            );
          }

          const occurrences = current.split(args.oldString).length - 1;

          if (occurrences === 0) {
            throw new Error(
              'oldString was not found in the lesson. Call get_lesson_content and copy the fragment EXACTLY (verbatim: same whitespace, quotes, and HTML entities) before retrying.'
            );
          }

          if (occurrences > 1 && !args.replaceAll) {
            throw new Error(
              `oldString appears ${occurrences} times (ambiguous). Include more surrounding context to make it unique, or pass replaceAll: true to replace every occurrence.`
            );
          }

          if (/<h[12][\s>]/i.test(args.newString)) {
            throw new Error(
              'newString must not contain <h1> or <h2>. Lesson headings start at <h3>. Adjust the heading level and retry.'
            );
          }

          // Repair SVG geometry on the replacement fragment, if it brings one (a
          // diagram should go through replace_lesson_block by its own id, but a
          // fragment can still carry an <svg>); ensures it keeps viewBox +
          // explicit width/height so it isn't clipped. No-op for non-SVG fragments.
          const newString = convertMarkdownMathToKatex(
            args.newString.includes('<svg') ? repararDiagrama(args.newString) : args.newString
          );

          // String replace (no regex) so $&, $1, $$ etc. in newString are not interpreted.
          const reemplazado = args.replaceAll
            ? current.split(args.oldString).join(newString)
            : current.replace(args.oldString, () => newString);

          if (reemplazado === current) {
            throw new Error('The replacement produced no change (oldString and newString are equivalent).');
          }

          // Acá el riel se mide sobre la lección ENTERA y no sobre el fragmento:
          // `oldString` puede ser un pedacito de un `<ul>` y llevarse el cierre,
          // y lo único que dice si se perdió un ejemplo es cuántas marcas
          // quedaron en el resultado. Ver `conservacion.ts`.
          negarPerdidaEstructural({
            alcance: 'lesson',
            antes: current,
            despues: reemplazado,
            esBorrado: !args.newString.trim()
          });

          // Un bloque entero pegado por acá nace sin id y no se podría volver a
          // editar por bloque; y una lección vieja, anterior a los ids, se vuelve
          // direccionable en su primera edición. Ver `lesson-blocks.ts`.
          const updated = asignarIdsDeBloque(quitarDiagramasDuplicados(reemplazado, lesson.title));

          await upsertLessonLanguageService(lessonId, {
            locale,
            content: updated
          });

          // Anotado despues de guardar: el registro dice lo que paso.
          anotarCambio(registro, 'edito', (lesson as { title?: string | null })?.title ?? lessonId, {
            entidad: { tipo: 'Lesson', id: lessonId }
          });

          // El informe que ve la docente, al día. Ver `recalcularInforme`.
          await recalcularInforme({
            lessonId,
            lessonTitle: lesson.title,
            contenido: updated,
            informe: (lesson as { buildReport?: unknown }).buildReport
          });

          // Si esta lección quedó marcada —o el plan mandó cambiarla— se la
          // vuelve a mirar ENTERA. Es el caso que dejó pasar una afirmación sin
          // respaldo: el agente arregló la frase citada y la misma afirmación
          // siguió en otros cinco lugares. Ver `revisarLeccionEditada`.
          const revision = await revisarLeccionEditada({
            lessonId,
            lessonTitle: lesson.title,
            contenido: updated
          });

          return {
            lessonId,
            lessonTitle: lesson.title,
            locale,
            replacements: args.replaceAll ? occurrences : 1,
            contentLength: updated.length,
            updated: true,
            ...(revision.groundingResolved ? { groundingResolved: true } : {}),
            // Only inspect what this edit wrote — warning about a pre-existing
            // diagram elsewhere in the lesson would send the model chasing
            // something the teacher didn't ask it to touch. El fundamento es la
            // excepción: ahí el recorte era el defecto.
            ...contentWarningFields({
              svgWarnings: newString.includes('<svg') ? validateSvgDiagram(newString) : [],
              mathWarnings: validateLessonMath(newString),
              groundingWarnings: revision.groundingWarnings,
              unsupportedTokens: revision.unsupportedTokens,
              groundingStatus: revision.groundingStatus,
              groundingReason: revision.groundingReason,
              camino: 'block'
            })
          };
        });
      }
    }),

    create_exercise: tool({
      description:
        'Create a new exercise with questions and answer options in this course — for questions the TEACHER dictated. To build an exercise from the lessons, use write_questions instead: a writer that sees the lessons in full writes them. Every question needs its `evidence`: the sentence of the lesson it tests, copied verbatim (read the lessons with read_lessons and copy from there). The server checks each evidence against the lessons this exercise covers and creates nothing if one of them is not there.',
      inputSchema: createExerciseParam,
      execute: async (args) => {
        return executeAgentTool('create_exercise', { orgId, userId, courseId, args }, async () => {
          const lessonId = args.lessonId ? await manijas.leccion(args.lessonId) : undefined;
          const sectionId = args.sectionId ? await manijas.seccion(args.sectionId) : undefined;

          if (lessonId) {
            await verifyLessonBelongsToCourse(lessonId, courseId);
          }

          if (sectionId) {
            await verifySectionBelongsToCourse(sectionId, courseId);
          }

          const boundId = await findBoundEntity(args.planKey, 'exercise');

          if (boundId) {
            const existing = await getExercise(boundId).catch(() => null);
            return {
              id: boundId,
              handle: await manijas.manijaDe(boundId),
              title: existing?.title ?? args.title,
              questionCount: existing?.questions?.length ?? 0,
              reused: true,
              note: 'This plan item was already built. Reusing the existing exercise — add questions with write_questions (passing this exerciseId) instead of creating a duplicate.'
            };
          }

          // Sin atadura: mirar si esta sección ya tiene este ejercicio. Ver pieza-existente.ts.
          if (sectionId) {
            const equivalente = piezaEquivalente(await getCourseContentItems(courseId), {
              tipo: 'exercise',
              sectionId,
              titulo: args.title
            });

            if (equivalente?.id) {
              await recordBinding(args.planKey, equivalente.id);
              const preguntas = equivalente.questionCount ?? 0;

              return {
                id: equivalente.id,
                handle: await manijas.manijaDe(equivalente.id),
                title: equivalente.title ?? args.title,
                questionCount: preguntas,
                reused: true,
                note:
                  preguntas > 0
                    ? `This section already has this exercise, with ${preguntas} questions, so nothing was created. Treat it as built.`
                    : 'This section already has this exercise, but with no questions. Nothing was created: fill it with write_questions, passing this exerciseId and the lessons it covers.'
              };
            }
          }

          /**
           * Un ejercicio sin preguntas no es un ejercicio: es una cáscara.
           *
           * Se aceptaba en silencio y se contestaba `questionCount: 0` sin
           * objetar nada. Así quedó el examen final de un curso real: en su
           * último paso la ronda creó el contenedor vacío y nunca volvió. El
           * contenedor existe, así que ningún chequeo lo extraña como faltante,
           * y el alumno abre un examen sin nada que responder.
           *
           * Se rechaza en vez de avisar porque acá el modelo TIENE la salida a
           * mano: si no le entran las preguntas en lo que le queda de ronda, lo
           * correcto es no crearlo y decirlo.
           */
          if (args.questions.length === 0) {
            throw new Error(
              'An exercise needs at least one question. Do not create an empty shell to fill in later: it counts as built and nothing will flag it as missing. If the questions will not fit in what is left of this round, skip it and say so in your reply.'
            );
          }

          // Cada pregunta tiene que salir de una frase que la lección dice, y
          // esa frase se busca. Ver `evidencia-de-preguntas.ts`.
          await exigirEvidencias(args.questions, await leccionesQueCubre({ lessonId, sectionId }));

          const exercise = await createExercise({
            title: args.title,
            description: args.description,
            courseId,
            lessonId,
            sectionId,
            order: args.order,
            questions: args.questions.map((q, i) => ({
              question: q.question,
              questionTypeId: q.questionTypeId,
              points: q.points,
              order: q.order ?? i,
              options: alGuardar(
                q.options.map((o) => ({ label: o.label, isCorrect: o.isCorrect })),
                q.questionTypeId
              ),
              // Donde vive la respuesta de los tipos que no usan opciones, y
              // desde ahora también la evidencia de la pregunta.
              settings: settingsConEvidencia(q)
            }))
          });
          // Un ejercicio más en una sección: su manija no existía hasta recién.
          manijas.invalidar();
          anotarCambio(registro, 'creo', exercise.title ?? args.title, {
            entidad: { tipo: 'Exercise', id: exercise.id },
            agregadas: resumenDeAgregadas(args.questions)
          });
          await recordBinding(args.planKey, exercise.id);
          return {
            id: exercise.id,
            handle: await manijas.manijaDe(exercise.id),
            title: exercise.title,
            questionCount: args.questions.length
          };
        });
      }
    }),

    update_exercise: tool({
      description:
        "Update an existing exercise's metadata (title, description, linked lesson, section, order, due date, lock state, allow-multiple-attempts). Use this for editing the exercise itself — not for changing its questions. To edit questions, use update_questions; to add questions, use add_questions.",
      inputSchema: updateExerciseParam,
      execute: async (args) => {
        return executeAgentTool('update_exercise', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          const lessonId = args.lessonId ? await manijas.leccion(args.lessonId) : undefined;
          const sectionId = args.sectionId ? await manijas.seccion(args.sectionId) : undefined;

          await verifyExerciseBelongsToCourse(exerciseId, courseId);

          if (lessonId) {
            await verifyLessonBelongsToCourse(lessonId, courseId);
          }

          if (sectionId) {
            await verifySectionBelongsToCourse(sectionId, courseId);
          }

          const updated = await updateExerciseService(exerciseId, {
            title: args.title,
            description: args.description,
            lessonId,
            sectionId,
            order: args.order,
            dueBy: args.dueBy,
            isUnlocked: args.isUnlocked,
            allowMultipleAttempts: args.allowMultipleAttempts
          });

          // Mudarlo de sección o reordenarlo cambia su lugar, y la manija es el
          // lugar.
          const movido = sectionId !== undefined || args.order !== undefined;

          if (movido) manijas.invalidar();

          return {
            id: updated.id,
            title: updated.title,
            description: updated.description ?? null,
            dueBy: updated.dueBy ?? null,
            updated: true,
            ...(movido ? { note: 'Handles changed: call get_course_structure before using one.' } : {})
          };
        });
      }
    }),

    update_exercise_section: tool({
      description:
        'Update the title and/or description of one section inside an exercise (question groups). This is not the same as update_section, which edits course outline sections. Always use ids from get_exercise_details `sections` for this tool.',
      inputSchema: updateExerciseSectionParam,
      execute: async (args) => {
        return executeAgentTool('update_exercise_section', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          const exerciseSectionId = await resolverBloqueDeEjercicio(exerciseId, args.exerciseSectionId);

          assertValidUuid('Exercise', exerciseId);
          assertValidUuid('ExerciseSection', exerciseSectionId);

          await verifyExerciseBelongsToCourse(exerciseId, courseId);

          const updated = await updateExerciseSectionMetadataService(exerciseId, exerciseSectionId, {
            ...(args.title !== undefined ? { title: args.title } : {}),
            ...(args.description !== undefined ? { description: args.description } : {})
          });

          return { ...updated, updated: true };
        });
      }
    }),

    create_exercise_section: tool({
      description:
        'Create a new section inside an existing exercise. Use this to add a question block before adding or moving questions into it.',
      inputSchema: createExerciseSectionParam,
      execute: async (args) => {
        return executeAgentTool('create_exercise_section', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);

          assertValidUuid('Exercise', exerciseId);

          await verifyExerciseBelongsToCourse(exerciseId, courseId);

          // Sin `manijas.invalidar()` a propósito: el mapa del curso no lleva
          // bloques —se resuelven contra el ejercicio en cada llamada— así que
          // un bloque nuevo no puede dejarlo viejo.
          const created = await createExerciseSectionService(exerciseId, {
            title: args.title,
            description: args.description,
            order: args.order,
            colorTheme: args.colorTheme,
            afterBehavior: args.afterBehavior
          });

          return { ...created, created: true };
        });
      }
    }),

    add_questions: tool({
      description:
        'Add questions the TEACHER dictated to an existing exercise in this course. To add questions written from the lessons, use write_questions instead. When get_exercise_details lists in-exercise sections, pass exerciseSectionId so new questions are added to the correct block. Like create_exercise, every question needs its `evidence` — the sentence of the lesson it tests, copied verbatim — and nothing is added if one of them is not in the lessons this exercise covers.',
      inputSchema: addQuestionsParam,
      execute: async (args) => {
        return executeAgentTool('add_questions', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          const exerciseSectionId =
            args.exerciseSectionId !== undefined
              ? await resolverBloqueDeEjercicio(exerciseId, args.exerciseSectionId)
              : undefined;

          await verifyExerciseBelongsToCourse(exerciseId, courseId);

          if (exerciseSectionId !== undefined) {
            assertValidUuid('ExerciseSection', exerciseSectionId);

            const sections = await getExerciseSectionsByExerciseId(exerciseId);
            const belongs = sections.some((section) => section.id === exerciseSectionId);

            if (!belongs) {
              throw new AppError(
                'That exercise section was not found on this exercise. Call get_exercise_details and use a section id from the sections array.',
                'VALIDATION_ERROR',
                404
              );
            }
          }

          const existingExercise = await getExercise(exerciseId);

          const vinculo = existingExercise as { lessonId?: string | null; sectionId?: string | null };
          await exigirEvidencias(
            args.questions,
            await leccionesQueCubre({
              lessonId: vinculo.lessonId ?? undefined,
              sectionId: vinculo.sectionId ?? undefined
            })
          );

          const existingQuestions = existingExercise.questions || [];
          const nextOrder = existingQuestions.length;

          const newQuestions = args.questions.map((q, i) => ({
            question: q.question,
            questionTypeId: q.questionTypeId,
            points: q.points,
            order: q.order ?? nextOrder + i,
            ...(exerciseSectionId !== undefined ? { exerciseSectionId } : {}),
            options: alGuardar(
              q.options.map((o) => ({ label: o.label, isCorrect: o.isCorrect })),
              q.questionTypeId
            ),
            // Donde vive la respuesta de los tipos que no usan opciones, y
            // desde ahora también la evidencia de la pregunta.
            settings: settingsConEvidencia(q)
          }));

          const propuesta = await proponerSiTieneEntregas({
            herramienta: 'add_questions',
            exerciseId,
            exerciseTitle: existingExercise.title ?? exerciseId,
            preguntasDeHoy: existingQuestions,
            cuerpo: {
              tipo: 'agregar',
              preguntas: newQuestions.map(({ order: _order, exerciseSectionId: _bloque, ...pregunta }) => pregunta),
              ...(exerciseSectionId ? { exerciseSectionId } : {})
            },
            agregadas: resumenDeAgregadas(newQuestions)
          });

          if (propuesta) return propuesta;

          // Sólo las nuevas: el servicio no toca las preguntas que no recibe. Reenviar
          // las viejas era reescribirlas, y así se perdía la respuesta de las numéricas.
          await updateExerciseService(exerciseId, { questions: newQuestions });
          anotarCambio(registro, 'pregunto', existingExercise.title ?? exerciseId, {
            entidad: { tipo: 'Exercise', id: exerciseId },
            agregadas: resumenDeAgregadas(newQuestions)
          });
          return {
            exerciseId,
            exerciseTitle: existingExercise.title,
            addedCount: args.questions.length,
            totalCount: existingQuestions.length + newQuestions.length
          };
        });
      }
    }),

    /**
     * Las preguntas las escribe quien leyó las lecciones.
     *
     * ── Por qué una herramienta y no una instrucción ─────────────────────────
     *
     * Durante una construcción el constructor NO vio el texto de ninguna
     * lección: las escribe `write_lesson` con contexto limpio. Escribía igual
     * las preguntas, sobre lo que suponía que cada lección decía. Medido el
     * 2026-09-21: 4 de 8 preguntas de una autoevaluación no salían de la
     * lección que evaluaban, con el viejo control de lectura en verde — porque
     * ese control comprobaba que hubiera LEÍDO, no que hubiera USADO.
     *
     * Acá el texto va a quien escribe, y lo que vuelve trae la frase de la
     * lección que cada pregunta evalúa. Esa frase se busca en el servidor: la
     * pregunta cuya evidencia no aparece se descarta y nunca llega al curso.
     *
     * ── Por qué descarta en vez de rechazar todo ─────────────────────────────
     *
     * Al revés que `create_exercise`. Ahí las preguntas las escribió el modelo
     * que está conversando, que puede corregirlas y reintentar; acá las escribió
     * un sub-agente que ya cobró su llamada, y tirar ocho preguntas buenas
     * porque dos no verifican sería pagar de nuevo por lo mismo. Las descartadas
     * vuelven en el resultado, para que el constructor pueda contarlo.
     */
    write_questions: tool({
      description:
        'Write the questions of an exercise FROM the lessons it covers — the normal way to build an exercise. A writer sees the full text of the lessons you list (and nothing else), writes the questions, and returns with each one the sentence of the lesson it tests; the server checks that sentence is really there and drops any question whose sentence is not. Pass exerciseId to add to an existing exercise, or title + sectionId/lessonId (+ order, planKey) to create it. Use blockTitle to put them in a new question block — that is how the final exam is built, one call per prior course section. You do NOT need to read the lessons first: the writer reads them.',
      inputSchema: writeQuestionsParam,
      execute: async (args) => {
        return executeAgentTool('write_questions', { orgId, userId, courseId, args }, async () => {
          if (!escribirPreguntas) {
            throw new Error(
              'The question writer is unavailable on this turn. Read the lessons with read_lessons and write the questions yourself with create_exercise or add_questions, giving each one its evidence.'
            );
          }

          /**
           * El texto de las lecciones, ANTES de gastar la llamada al escritor.
           *
           * Una lección vacía no puede sostener una pregunta, y pedírselas al
           * escritor sobre un texto que no existe termina en preguntas
           * inventadas que la evidencia después descarta: el mismo resultado,
           * pagando la llamada.
           */
          const contenidos = await getCourseLessonContents(courseId, locale);
          const porId = new Map(contenidos.map((fila) => [fila.id, fila]));
          const lecciones: Array<{ id: string; title: string; text: string }> = [];
          const sinContenido: string[] = [];

          for (const valor of [...new Set(args.lessons)]) {
            const lessonId = await manijas.leccion(valor);
            await verifyLessonBelongsToCourse(lessonId, courseId);

            const fila = porId.get(lessonId);
            const texto = textoDeLeccion(fila?.content ?? '');

            if (!texto) {
              sinContenido.push(fila?.title ?? valor);
              continue;
            }

            lecciones.push({ id: lessonId, title: fila?.title ?? '(untitled)', text: texto });
          }

          if (lecciones.length === 0) {
            throw new Error(
              `Nothing was created: none of those lessons has content yet${
                sinContenido.length > 0 ? ` (${sinContenido.join(', ')})` : ''
              }. Write the lessons first — an exercise cannot test what is not written.`
            );
          }

          // En qué ejercicio van. El nuevo NO se crea todavía: un ejercicio sin
          // preguntas es una cáscara que cuenta como construida y que nada
          // reclama como faltante, así que primero tiene que haber preguntas.
          const sectionId = args.sectionId ? await manijas.seccion(args.sectionId) : undefined;
          const lessonId = args.lessonId ? await manijas.leccion(args.lessonId) : undefined;

          if (sectionId) await verifySectionBelongsToCourse(sectionId, courseId);
          if (lessonId) await verifyLessonBelongsToCourse(lessonId, courseId);

          let exerciseId: string | null = null;
          let exerciseTitle = args.title ?? '';
          let preguntasQueYaTiene = 0;

          // Anti-duplicado, el mismo de `create_exercise`: la atadura del plan
          // primero, y si no hay, la pieza equivalente de esa sección. Se mira
          // dos veces: al empezar y justo antes de crear (ver más abajo).
          const ejercicioYaConstruido = async (): Promise<string | null> => {
            if (!args.title) return null;

            return (
              (await findBoundEntity(args.planKey, 'exercise')) ??
              (sectionId
                ? (piezaEquivalente(await getCourseContentItems(courseId), {
                    tipo: 'exercise',
                    sectionId,
                    titulo: args.title
                  })?.id ?? null)
                : null)
            );
          };

          if (args.exerciseId) {
            exerciseId = await manijas.ejercicio(args.exerciseId);
            await verifyExerciseBelongsToCourse(exerciseId, courseId);

            const existente = await getExercise(exerciseId).catch(() => null);
            exerciseTitle = existente?.title ?? exerciseTitle;
            preguntasQueYaTiene = existente?.questions?.length ?? 0;
          } else {
            if (!args.title) {
              throw new Error(
                'Pass exerciseId to add questions to an existing exercise, or title (plus sectionId and order, or lessonId) to create one.'
              );
            }

            const yaConstruido = await ejercicioYaConstruido();

            if (yaConstruido) {
              await recordBinding(args.planKey, yaConstruido);
              const existente = await getExercise(yaConstruido).catch(() => null);
              const preguntas = existente?.questions?.length ?? 0;

              // Ya tiene preguntas y no se pidió un bloque nuevo: es un
              // reintento sobre algo hecho, y escribir otra vez lo duplicaría.
              // Con `blockTitle` sí se sigue: cada bloque es otro tramo del
              // examen y el ejercicio se llena de a uno.
              if (preguntas > 0 && !args.blockTitle) {
                return {
                  exerciseId: yaConstruido,
                  handle: await manijas.manijaDe(yaConstruido),
                  title: existente?.title ?? args.title,
                  added: 0,
                  questionCount: preguntas,
                  reused: true,
                  note: `This exercise already exists with ${preguntas} question(s), so nothing was written. Treat it as built.`
                };
              }

              exerciseId = yaConstruido;
              exerciseTitle = existente?.title ?? args.title;
              preguntasQueYaTiene = preguntas;
            }
          }

          const totalTexto = lecciones.reduce((suma, leccion) => suma + leccion.text.length, 0);
          const cuantas = args.count ?? cuantasPreguntas(totalTexto);

          let escrito;

          try {
            escrito = await escribirPreguntas({
              exerciseTitle: exerciseTitle || args.title || 'Exercise',
              brief: args.brief,
              count: cuantas,
              lecciones: lecciones.map(({ title, text }) => ({ title, text })),
              locale
            });
          } catch (error) {
            const motivo = error instanceof Error ? error.message : String(error);

            throw new Error(
              `The question writer failed: ${motivo} Nothing was created. Retry write_questions once; if it fails again, read the lessons with read_lessons and write the questions yourself with create_exercise, giving each one its evidence.`
            );
          }

          const textosDeLasLecciones = lecciones.map((leccion) => leccion.text);

          /**
           * Una tanda del escritor, revisada: la evidencia primero y la regla
           * del tipo después.
           *
           * La evidencia se contrasta contra el texto de ESTAS lecciones y no
           * el del curso: el escritor no vio ninguna otra, así que una frase
           * que aparece en otra lección no salió de lo que él leyó.
           */
          const revisarTanda = (preguntas: typeof escrito.preguntas) => {
            const { validas, rechazadas } = verificarEvidencias(preguntas, textosDeLasLecciones);
            const descartadas = rechazadas.map((rechazada) => ({
              question: rechazada.question,
              evidence: rechazada.evidence,
              reason: 'its evidence is not in the lessons this exercise covers',
              porOpciones: false
            }));
            const aceptadas: Array<z.infer<typeof questionSchema>> = [];
            const sinOpciones: Array<{ question: string; questionTypeId: number }> = [];

            // Y la regla de cada tipo, que el esquema de salida del escritor no
            // lleva a propósito: una numérica sin respuesta la rechaza después
            // el servicio, y ahí se cae la llamada entera en vez de esa pregunta.
            for (const pregunta of validas) {
              const revisada = questionSchema.safeParse(conRespuestaNumerica(pregunta));

              if (revisada.success) {
                aceptadas.push(revisada.data);
                continue;
              }

              const porOpciones = revisada.error.issues.some((issue) => issue.path[0] === 'options');

              if (porOpciones) sinOpciones.push({ question: pregunta.question, questionTypeId: pregunta.questionTypeId });

              descartadas.push({
                question: pregunta.question,
                evidence: pregunta.evidence,
                reason: revisada.error.issues.map((issue) => issue.message).join(' '),
                porOpciones
              });
            }

            return { aceptadas, descartadas, sinOpciones };
          };

          const primeraTanda = revisarTanda(escrito.preguntas);
          const aceptadas = [...primeraTanda.aceptadas];
          let descartadas = primeraTanda.descartadas;
          const vistas = new Set(aceptadas.map(claveDePregunta));

          /**
           * El rebote por opciones: se le vuelve a pedir UNA vez.
           *
           * Mismo patrón que el rebote de `write_lesson`, y por el mismo motivo:
           * quien tiene las lecciones delante es el escritor, no el constructor,
           * y devolverle el hueco al constructor lo pone a escribir preguntas
           * sobre un texto que no leyó. Medido el 2026-09-22: cinco preguntas de
           * opción creadas sin una sola opción, imposibles de contestar.
           *
           * Una vez y no hasta que quede limpio: lo que falta acá es un campo
           * que el escritor omitió, no un juicio difícil, y un tercer intento es
           * pagar otra llamada entera por lo mismo.
           */
          if (primeraTanda.sinOpciones.length > 0) {
            console.log(
              `[question-writer] "${exerciseTitle || args.title}": ${primeraTanda.sinOpciones.length} sin opciones, rebote`
            );

            const reintento = await escribirPreguntas({
              exerciseTitle: exerciseTitle || args.title || 'Exercise',
              brief: [args.brief, notaDeOpciones(primeraTanda.sinOpciones)].filter(Boolean).join('\n\n'),
              count: primeraTanda.sinOpciones.length,
              lecciones: lecciones.map(({ title, text }) => ({ title, text })),
              locale
            }).catch((error: unknown) => {
              // Falla abierto: lo que la primera tanda aceptó ya está bien, y
              // perderlo porque el rebote no salió sería peor que quedarse con
              // menos preguntas.
              console.error('[question-writer] el rebote por opciones falló:', error);
              return null;
            });

            if (reintento) {
              const segundaTanda = revisarTanda(reintento.preguntas);

              for (const pregunta of segundaTanda.aceptadas) {
                const clave = claveDePregunta(pregunta);

                // Sin repetir por texto: el escritor puede devolver de nuevo una
                // que ya había salido bien en la primera tanda.
                if (vistas.has(clave)) continue;

                vistas.add(clave);
                aceptadas.push(pregunta);
              }

              // Las que el rebote arregló dejan de estar rechazadas; las que
              // siguen faltando quedan, con el motivo de la segunda vuelta.
              descartadas = [
                ...primeraTanda.descartadas.filter(
                  (descartada) => !descartada.porOpciones || !vistas.has(claveDePregunta(descartada))
                ),
                ...segundaTanda.descartadas
              ];
            }
          }

          /**
           * Lo rechazado, como lo lee el modelo.
           *
           * `porOpciones` es contabilidad interna del rebote y no sale. Y se
           * deduplica por texto: el escritor puede devolver la misma pregunta
           * mal dos veces, y listarla dos veces sólo haría más larga la lista
           * sin decir nada nuevo.
           */
          const rechazadasParaElModelo = () => {
            const porTexto = new Map<string, { question: string; evidence: string; reason: string }>();

            for (const { question, evidence, reason } of descartadas) {
              porTexto.set(claveDePregunta({ question }), { question, evidence, reason });
            }

            return [...porTexto.values()];
          };

          if (aceptadas.length === 0) {
            return {
              ...(exerciseId ? { exerciseId } : {}),
              added: 0,
              rejected: rechazadasParaElModelo(),
              ...(escrito.nota ? { writerNote: escrito.nota } : {}),
              note: 'Nothing was created: not one question came back with a sentence that is actually in those lessons. Do NOT write the questions yourself to fill the gap — check you passed the right lessons, and tell the teacher if those lessons have nothing to assess.'
            };
          }

          const filasDePregunta = (desde: number, exerciseSectionId?: string) =>
            aceptadas.map((pregunta, i) => ({
              question: pregunta.question,
              questionTypeId: pregunta.questionTypeId,
              points: pregunta.points,
              order: desde + i,
              ...(exerciseSectionId ? { exerciseSectionId } : {}),
              options: alGuardar(
                pregunta.options.map((opcion) => ({ label: opcion.label, isCorrect: opcion.isCorrect })),
                pregunta.questionTypeId
              ),
              settings: settingsConEvidencia(pregunta)
            }));

          let creado = false;

          /**
           * La atadura se vuelve a mirar JUSTO antes de crear.
           *
           * El escritor tarda de 9 a 15 s y el ejercicio se crea al final —a
           * propósito: una cáscara sin preguntas contaría como construida—. En
           * esa ventana otra ronda sobre el mismo ítem del plan pudo haberlo
           * creado: medido el 2026-09-29, dos rondas se solaparon dos veces en
           * la misma tarde. Mirar sólo al empezar dejaba la ventana abierta los
           * quince segundos del escritor; mirando acá queda en milisegundos.
           */
          if (!exerciseId) {
            const creadoPorOtra = await ejercicioYaConstruido();

            if (creadoPorOtra) {
              const existente = await getExercise(creadoPorOtra).catch(() => null);
              const preguntas = existente?.questions?.length ?? 0;

              if (preguntas > 0 && !args.blockTitle) {
                return {
                  exerciseId: creadoPorOtra,
                  handle: await manijas.manijaDe(creadoPorOtra),
                  title: existente?.title ?? args.title,
                  added: 0,
                  questionCount: preguntas,
                  reused: true,
                  note: `This exercise was built while these questions were being written (it already has ${preguntas} question(s)), so nothing was added. Treat it as built.`
                };
              }

              await recordBinding(args.planKey, creadoPorOtra);

              exerciseId = creadoPorOtra;
              exerciseTitle = existente?.title ?? args.title ?? exerciseTitle;
              preguntasQueYaTiene = preguntas;
            }
          }

          if (!exerciseId) {
            // Sin bloque, el ejercicio nace con sus preguntas adentro, en una
            // sola transacción: es lo que evita la cáscara vacía que un fallo a
            // mitad de camino dejaría. Con bloque hay que crearlo antes de
            // poder asignarlas, y ahí sí son dos pasos.
            const exercise = await createExercise({
              title: args.title!,
              courseId,
              lessonId,
              sectionId,
              order: args.order,
              questions: args.blockTitle ? [] : filasDePregunta(0)
            });

            // El ejercicio nuevo todavía no tiene manija, y las de sus hermanos
            // pueden haberse corrido.
            manijas.invalidar();
            await recordBinding(args.planKey, exercise.id);

            exerciseId = exercise.id;
            exerciseTitle = exercise.title ?? args.title!;
            creado = true;
          }

          // Un ejercicio que ya existía puede tener entregas: ahí no se agrega
          // nada (ni el bloque nuevo) sin que la docente lo apruebe. Es el camino
          // por donde entraron las doce preguntas al examen ya rendido.
          if (!creado) {
            const deHoy = await getExercise(exerciseId).catch(() => null);
            const propuesta = await proponerSiTieneEntregas({
              herramienta: 'write_questions',
              exerciseId,
              exerciseTitle,
              preguntasDeHoy: deHoy?.questions ?? [],
              cuerpo: {
                tipo: 'agregar',
                preguntas: filasDePregunta(0).map(({ order: _order, ...pregunta }) => pregunta),
                ...(args.blockTitle ? { bloqueNuevo: args.blockTitle } : {})
              },
              agregadas: resumenDeAgregadas(aceptadas)
            });

            if (propuesta) return propuesta;
          }

          let exerciseSectionId: string | undefined;

          if (args.blockTitle) {
            const bloques = await getExerciseSectionsByExerciseId(exerciseId);
            const bloque = await createExerciseSectionService(exerciseId, {
              title: args.blockTitle,
              order: bloques.length
            });

            exerciseSectionId = bloque.id;
          }

          // Sólo cuando las preguntas no viajaron ya en el alta. Se mandan sólo
          // las nuevas: reenviar las viejas las reescribe, y así se perdía la
          // respuesta de las numéricas.
          if (exerciseSectionId || !creado) {
            await updateExerciseService(exerciseId, {
              questions: filasDePregunta(preguntasQueYaTiene, exerciseSectionId)
            });
          }

          anotarCambio(registro, creado ? 'creo' : 'pregunto', exerciseTitle, {
            entidad: { tipo: 'Exercise', id: exerciseId },
            agregadas: resumenDeAgregadas(filasDePregunta(preguntasQueYaTiene))
          });

          return {
            exerciseId,
            handle: await manijas.manijaDe(exerciseId),
            title: exerciseTitle,
            added: aceptadas.length,
            ...(creado ? { created: true } : {}),
            ...(exerciseSectionId ? { exerciseSectionId, blockTitle: args.blockTitle } : {}),
            ...(descartadas.length > 0 ? { rejected: rechazadasParaElModelo() } : {}),
            ...(sinContenido.length > 0 ? { lessonsWithoutContent: sinContenido } : {}),
            ...(escrito.nota ? { writerNote: escrito.nota } : {}),
            note:
              'Every question saved quotes a sentence of the lessons you listed. Do not restate them in chat — the teacher reads them in the exercise.' +
              (descartadas.length > 0
                ? ` ${descartadas.length} question(s) were discarded because the server could not find their evidence in those lessons: that is the check doing its job, so do NOT write them by hand.`
                : '') +
              (escrito.nota ? ' Pass the writerNote on to the teacher.' : '')
          };
        });
      }
    }),

    update_questions: tool({
      description:
        'Update existing questions in an exercise. Pass only fields you want to change; `id` identifies the question. Optional `exerciseSectionId` moves the question to another in-exercise block (use get_exercise_details section ids), or null to unassign. For NUMERIC, the correct answer is `settings.correctValue` (number) — do NOT add options to NUMERIC questions. For STAR use `settings.correctValue`. For WORD_BANK use `settings.correctAnswers` and `settings.template`. RADIO/CHECKBOX/TRUE_FALSE use `options[].isCorrect` (include option `id` to edit, omit `id` to add). `settings` is shallow-merged with existing settings. Omit `options` entirely to leave existing options untouched.',
      inputSchema: updateQuestionsParam,
      execute: async (args) => {
        return executeAgentTool('update_questions', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          await verifyExerciseBelongsToCourse(exerciseId, courseId);

          // Los parches se resuelven acá, una vez, y desde acá se trabaja con la
          // copia resuelta: si el modelo nombró el bloque por manija, el id que
          // llega a la base tiene que ser el mismo que se validó.
          const parches = await Promise.all(
            args.questions.map(async (patch) => ({
              ...patch,
              ...(patch.exerciseSectionId
                ? { exerciseSectionId: await resolverBloqueDeEjercicio(exerciseId, patch.exerciseSectionId) }
                : {})
            }))
          );

          const sectionIdsInPatches = new Set<string>();
          for (const patch of parches) {
            if (patch.exerciseSectionId === undefined || patch.exerciseSectionId === null) {
              continue;
            }

            assertValidUuid('ExerciseSection', patch.exerciseSectionId);
            sectionIdsInPatches.add(patch.exerciseSectionId);
          }

          if (sectionIdsInPatches.size > 0) {
            const sections = await getExerciseSectionsByExerciseId(exerciseId);
            const validIds = new Set(sections.map((section) => section.id));

            for (const sectionId of sectionIdsInPatches) {
              if (!validIds.has(sectionId)) {
                throw new AppError(
                  'That exercise section was not found on this exercise. Call get_exercise_details and use a section id from the sections array.',
                  'VALIDATION_ERROR',
                  404
                );
              }
            }
          }

          const existing = await getExercise(exerciseId);

          const merged = buildUpdatedQuestions(
            (existing.questions || []).map((q) => ({
              id: q.id,
              title: q.title,
              questionTypeId: q.questionTypeId,
              points: q.points,
              order: q.order,
              exerciseSectionId: q.exerciseSectionId,
              settings: q.settings,
              options: q.options
            })),
            parches,
            exerciseId
          );

          // Reescribir una pregunta ya respondida cambia lo que dice la nota de
          // quien la respondió (y una correcta nueva no recalcula nada): con
          // entregas, lo decide la docente. El máximo nuevo sale de los puntos de
          // las parchadas, que son las únicas que cambian.
          const viejasPorId = new Map((existing.questions || []).map((q) => [String(q.id), q] as const));
          const diferenciaDePuntos = merged.reduce(
            (suma, nueva) => suma + Number(nueva.points ?? 0) - Number(viejasPorId.get(String(nueva.id))?.points ?? 0),
            0
          );
          const maximoDeHoy = (existing.questions || []).reduce((suma, q) => suma + Number(q.points ?? 0), 0);
          const propuesta = await proponerSiTieneEntregas({
            herramienta: 'update_questions',
            exerciseId,
            exerciseTitle: existing.title ?? exerciseId,
            preguntasDeHoy: existing.questions || [],
            cuerpo: { tipo: 'reescribir', parches },
            maximoDespues: maximoDeHoy + diferenciaDePuntos,
            cambios: cambiosDePreguntas(existing.questions ?? [], merged)
          });

          if (propuesta) return propuesta;

          await updateExerciseService(exerciseId, { questions: merged });

          // Anotado como las demás escrituras. Faltaba: una ronda que corrigió
          // preguntas existentes cerraba con el registro vacío, y la docente no
          // veía «Cambió las preguntas de…» justo cuando más importaba.
          anotarCambio(registro, 'pregunto', existing.title ?? exerciseId, {
            entidad: { tipo: 'Exercise', id: exerciseId },
            // El enunciado y la correcta, antes y después: una afirmación
            // invertida con la misma respuesta tiene que poder leerse.
            cambios: cambiosDePreguntas(existing.questions ?? [], merged)
          });

          return {
            exerciseId,
            exerciseTitle: existing.title,
            updatedCount: merged.length
          };
        });
      }
    }),

    reorder_content: tool({
      description:
        'Reorder sections, lessons, or exercises in this course. Can change the order of sections, change the order of lessons/exercises within a section, or move items between sections. Use get_course_structure first to see current order, and copy item IDs exactly from that response. Never rewrite or guess UUIDs.',
      inputSchema: reorderContentParam,
      execute: async (args) => {
        return executeAgentTool('reorder_content', { orgId, userId, courseId, args }, async () => {
          // Todo se resuelve ANTES de mover nada: una manija se lee contra el
          // orden viejo, y a mitad de un reordenamiento ya no significa lo mismo.
          const secciones = args.sections
            ? await Promise.all(
                args.sections.map(async (section) => ({ ...section, id: await manijas.seccion(section.id) }))
              )
            : undefined;
          const items = args.items
            ? await Promise.all(
                args.items.map(async (item) => ({
                  ...item,
                  id: item.type === 'LESSON' ? await manijas.leccion(item.id) : await manijas.ejercicio(item.id),
                  ...(item.sectionId ? { sectionId: await manijas.seccion(item.sectionId) } : {})
                }))
              )
            : undefined;

          if (secciones) {
            for (const section of secciones) {
              await verifySectionBelongsToCourse(section.id, courseId);
            }
          }

          if (items) {
            for (const item of items) {
              if (item.type === 'LESSON') {
                await verifyLessonBelongsToCourse(item.id, courseId);
              } else {
                await verifyExerciseBelongsToCourse(item.id, courseId);
              }

              if (item.sectionId) {
                await verifySectionBelongsToCourse(item.sectionId, courseId);
              }
            }
          }

          const resultado = await reorderCourseContent(courseId, { sections: secciones, items });

          // Esto es lo único que mueve a todo el mundo de lugar: después de acá,
          // cualquier manija que el modelo tenga anotada apunta a otra pieza.
          manijas.invalidar();

          return {
            ...resultado,
            note: 'Handles changed: call get_course_structure before using one.'
          };
        });
      }
    }),

    update_course_landing_page: tool({
      description:
        'Update course-level landing page fields for this course (public title, course description, overview, goals, requirements, the Description section after Requirements, instructor bio, pricing, banner image). The top-level course description field is plain text only—no HTML. All other narrative sections (overview, metadata goals/requirements, metadata description for the block after Requirements, instructor description, etc.) are HTML: paragraphs, lists, line breaks, bold, and italic only—never heading tags (h1–h6) because the UI shows section titles. Title is plain text. The courseId is automatically set — do not pass it.',
      inputSchema: updateCourseLandingPageParam,
      execute: async (args) => {
        return executeAgentTool('update_course_landing_page', { orgId, userId, courseId, args }, async () => {
          const result = await updateCourseLandingPageService(courseId, args as TCourseLandingPageUpdate);

          return {
            courseId: result.course.id,
            title: result.course.title,
            description: result.course.description,
            courseUrl: result.courseUrl,
            bannerImageUrl: result.bannerImageUrl,
            updated: true
          };
        });
      }
    }),

    check_course_go_live_readiness: tool({
      description:
        'Check whether this course is ready to go live. Returns blockers, warnings, suggested fixes, and the public course URL if available. This tool does not publish the course.',
      inputSchema: emptyParam,
      execute: async () => {
        return executeAgentTool('check_course_go_live_readiness', { orgId, userId, courseId }, async () => {
          return conElPlanPendiente(await getCourseGoLiveReadiness(courseId), progresoDelPlan?.());
        });
      }
    }),

    go_live_course: tool({
      description:
        'Publish this course only after the teacher explicitly asks to go live. Runs the readiness checklist first, generates a slug when needed, and fails with blockers if the course is not ready.',
      inputSchema: goLiveParam,
      execute: async (args) => {
        return executeAgentTool('go_live_course', { orgId, userId, courseId, args }, async () => {
          const result = await publishCourseWhenReady(courseId);
          // Publicado no es disponible: lo bloqueado el alumno no lo abre.
          const bloqueado = result.readiness.warnings.find((aviso) => aviso.code === LOCKED_FOR_LEARNERS);

          return {
            courseId: result.course.id,
            title: result.course.title,
            slug: result.course.slug,
            isPublished: result.course.isPublished,
            ...(bloqueado
              ? {
                  lockedForLearners: bloqueado.message,
                  note: 'The course is published, but NOT fully available: do not tell the teacher learners can take it without also telling them how many items are locked, and ask whether to unlock them now.'
                }
              : {}),
            readiness: result.readiness
          };
        });
      }
    }),

    /*
     * Un borrado grande se declara antes y se ejecuta después de que la
     * docente contestó. Ver `borrado-en-lote.ts`.
     */
    request_bulk_delete: tool({
      description: `Declare a delete of MORE than ${MAX_BORRADOS_SIN_LISTA} lessons, exercises or sections. It deletes NOTHING: it records the full list and returns it with what each item would take with it (graded submissions, learners who completed it). After calling it, show the teacher that list, ask them to confirm, and stop — the server refuses every delete for the rest of this round. In your next round, if the teacher confirmed, delete each item with delete_lesson / delete_exercise / delete_section. Call it once, with every item you intend to delete (the contents of a section before the section itself).`,
      inputSchema: requestBulkDeleteParam,
      execute: async (args) => {
        return executeAgentTool('request_bulk_delete', { orgId, userId, courseId, args }, async () => {
          const [sections, contenido] = await Promise.all([
            listCourseSections(courseId),
            getCourseContentItems(courseId)
          ]);

          const items = await Promise.all(
            args.items.map(async (pedido) => {
              if (pedido.kind === 'section') {
                const id = await manijas.seccion(pedido.id);
                const seccion = sections.find((s) => s.id === id);

                if (!seccion) throw new Error(`No section with id "${pedido.id}" exists in this course.`);

                return { kind: pedido.kind, id, title: seccion.title };
              }

              if (pedido.kind === 'lesson') {
                const id = await manijas.leccion(pedido.id);
                const fila = contenido.find((i) => i.id === id);

                if (!fila) throw new Error(`No lesson with id "${pedido.id}" exists in this course.`);

                const seVa = await loQueSeVaConLaLeccion(id);

                return {
                  kind: pedido.kind,
                  id,
                  title: fila.title,
                  ...(seVa.alumnosQueLaCompletaron > 0 ? { learnersWhoCompletedIt: seVa.alumnosQueLaCompletaron } : {}),
                  ...(seVa.ejerciciosConEntregas.length > 0
                    ? {
                        blockedBy: seVa.ejerciciosConEntregas.map(
                          (e) => `attached exercise "${e.title}" has ${e.entregas} graded submission(s)`
                        )
                      }
                    : {})
                };
              }

              const id = await manijas.ejercicio(pedido.id);
              const fila = contenido.find((i) => i.id === id);

              if (!fila) throw new Error(`No exercise with id "${pedido.id}" exists in this course.`);

              const entregas = await entregasDelEjercicio(id);

              return {
                kind: pedido.kind,
                id,
                title: fila.title,
                ...(entregas.cantidad > 0 ? { gradedSubmissions: entregas.cantidad } : {})
              };
            })
          );

          await borradoEnLote.declarar(items.map((item) => item.id));

          return {
            status: 'needs_teacher_confirmation',
            nothingWasDeleted: true,
            count: items.length,
            items,
            note: 'NOTHING WAS DELETED. Show the teacher this exact list — every title, and for each one the learners or graded submissions it would take with it — and ask them to confirm. Then stop: do not call any delete tool in this round. An exercise with graded submissions will still go to the approval card when you delete it; a lesson listed with `blockedBy` cannot be deleted until that exercise is resolved. Say so.'
          };
        });
      }
    }),

    /*
     * Borrar. Ver `deletion.ts` para por qué cada una pide el título.
     *
     * Son tres y no una genérica a propósito: una herramienta
     * `delete(type, id)` deja que un `type` equivocado apunte a la tabla que no
     * era, y acá el costo de equivocarse no se puede deshacer.
     */
    delete_lesson: tool({
      description:
        'Delete a lesson from this course, permanently. This also destroys its content, any exercise attached to it, and any learner progress on it — there is no undo. It is refused when an attached exercise already has learner submissions: those go through delete_exercise and the teacher’s approval. Pass `confirmTitle` with the lesson’s exact current title from get_course_structure; the delete is refused if it does not match. Only delete when the teacher asked for it: emptying a lesson is update_lesson_content with new text, not this.',
      inputSchema: deleteLessonParam,
      execute: async (args) => {
        return executeAgentTool('delete_lesson', { orgId, userId, courseId, args }, async () => {
          const lessonId = await manijas.leccion(args.lessonId);
          await verifyLessonBelongsToCourse(lessonId, courseId);
          const lesson = await getLesson(lessonId);

          if (!confirmacionCoincide(args.confirmTitle, lesson.title)) {
            throw new Error(
              avisoDeConfirmacion({
                tipo: 'lesson',
                id: lessonId,
                declarado: args.confirmTitle,
                real: lesson.title
              })
            );
          }

          // La base borra en cascada los ejercicios adjuntos y sus entregas. Un
          // ejercicio con entregas sólo se borra con la aprobación de la docente
          // (`delete_exercise`), y borrar la lección no puede ser el atajo que la
          // saltea. Ver `loQueSeVaConLaLeccion`.
          const seVa = await loQueSeVaConLaLeccion(lessonId);

          if (seVa.ejerciciosConEntregas.length > 0) {
            const lista = seVa.ejerciciosConEntregas
              .map((e) => `"${e.title ?? '(sin título)'}" (id: ${e.id}, ${e.entregas} graded submission(s))`)
              .join(', ');

            throw new Error(
              `Refusing to delete lesson "${lesson.title}": deleting it would also destroy ${lista}, attached to this lesson, together with the learners' grades. Nothing was deleted. Call delete_exercise on each one first — it will not delete either: it leaves the change waiting for the teacher's approval — and tell the teacher the lesson stays until they decide. Do NOT say the lesson was deleted.`
            );
          }

          await exigirPermisoParaBorrar(lessonId);
          await deleteLessonService(lessonId);
          // Borrar corre a las que venían detrás: la manija de cada una bajó uno.
          manijas.invalidar();
          anotarCambio(registro, 'borro', lesson.title ?? lessonId, {
            entidad: { tipo: 'Lesson', id: lessonId },
            ...(seVa.alumnosQueLaCompletaron > 0
              ? { cambios: [`se perdió el avance de ${seVa.alumnosQueLaCompletaron} alumno(s) en esta lección`] }
              : {})
          });

          return {
            deleted: true,
            id: lessonId,
            title: lesson.title,
            ...(seVa.alumnosQueLaCompletaron > 0
              ? {
                  learnersWhoHadCompletedIt: seVa.alumnosQueLaCompletaron,
                  progressNote: `${seVa.alumnosQueLaCompletaron} learner(s) had completed this lesson; that progress is gone and their completion percentage for the course changed. Tell the teacher, with the number.`
                }
              : {}),
            note: 'The lesson is gone, and the handles after it have shifted: call get_course_structure before using one. If it was part of an approved plan, the Plan Progress block will now show it as removed (🗑️) and you must NOT rebuild it — tell the teacher it is out of the plan too.'
          };
        });
      }
    }),

    delete_exercise: tool({
      description:
        'Delete an exercise from this course, permanently, along with its questions and any learner submissions. There is no undo. Pass `confirmTitle` with the exercise’s exact current title from get_course_structure; the delete is refused if it does not match.',
      inputSchema: deleteExerciseParam,
      execute: async (args) => {
        return executeAgentTool('delete_exercise', { orgId, userId, courseId, args }, async () => {
          const exerciseId = await manijas.ejercicio(args.exerciseId);
          await verifyExerciseBelongsToCourse(exerciseId, courseId);
          const exercise = await getExercise(exerciseId);

          if (!confirmacionCoincide(args.confirmTitle, exercise.title)) {
            throw new Error(
              avisoDeConfirmacion({
                tipo: 'exercise',
                id: exerciseId,
                declarado: args.confirmTitle,
                real: exercise.title
              })
            );
          }

          // Borrar un ejercicio con entregas borra las entregas y sus notas.
          const propuesta = await proponerSiTieneEntregas({
            herramienta: 'delete_exercise',
            exerciseId,
            exerciseTitle: exercise.title ?? exerciseId,
            preguntasDeHoy: exercise.questions || [],
            cuerpo: { tipo: 'borrar' }
          });

          if (propuesta) return propuesta;

          await exigirPermisoParaBorrar(exerciseId);
          await deleteExerciseForCourseService(courseId, exerciseId);
          manijas.invalidar();
          anotarCambio(registro, 'borro', exercise.title ?? exerciseId, { entidad: { tipo: 'Exercise', id: exerciseId } });

          return {
            deleted: true,
            id: exerciseId,
            title: exercise.title,
            note: 'Handles changed: call get_course_structure before using one.'
          };
        });
      }
    }),

    delete_section: tool({
      description:
        'Delete an EMPTY section from this course. If the section still contains lessons or exercises, the delete is refused and they are listed — remove them one by one first, so that destroying a whole branch of the course is never a single call. Pass `confirmTitle` with the section’s exact current title from get_course_structure.',
      inputSchema: deleteSectionParam,
      execute: async (args) => {
        return executeAgentTool('delete_section', { orgId, userId, courseId, args }, async () => {
          const sectionId = await manijas.seccion(args.sectionId);
          await verifySectionBelongsToCourse(sectionId, courseId);

          const [sections, items] = await Promise.all([listCourseSections(courseId), getCourseContentItems(courseId)]);
          const section = sections.find((s) => s.id === sectionId);

          if (!section) {
            throw new Error(
              `No section with id "${sectionId}" exists in this course. Call get_course_structure and use a real id.`
            );
          }

          // Una sección sin título no se puede confirmar por título, y ese es
          // justo el caso en que hay que negarse: sin nada contra qué contrastar,
          // el único control que tenemos no existe.
          if (!section.title) {
            throw new Error(
              `Section ${sectionId} has no title, so the confirmation check cannot run and this delete is refused. Give it a title with update_section first, or ask the teacher to delete it from the course page.`
            );
          }

          if (!confirmacionCoincide(args.confirmTitle, section.title)) {
            throw new Error(
              avisoDeConfirmacion({
                tipo: 'section',
                id: sectionId,
                declarado: args.confirmTitle,
                real: section.title
              })
            );
          }

          // Una sección borra en cascada todo lo que cuelga de ella. Que eso pase
          // en UNA llamada convierte un id equivocado en la pérdida de un curso
          // entero, así que se exige vaciarla primero: el modelo tiene que pasar
          // por cada hijo, y cada uno de esos pasos vuelve a pedir el título.
          const dentro = items.filter((i) => i.sectionId === sectionId);

          if (dentro.length > 0) {
            const lista = dentro.map((i) => `"${i.title ?? '(sin título)'}" (${i.type}, id: ${i.id})`).join(', ');

            throw new Error(
              `Refusing to delete section "${section.title}": it still contains ${dentro.length} item(s) — ${lista}. Nothing was deleted. Delete each one first with delete_lesson / delete_exercise, then delete the section. If the teacher only wanted the section EMPTIED, stop here: it is already empty once those are gone.`
            );
          }

          await exigirPermisoParaBorrar(sectionId);
          await deleteCourseSectionService(sectionId);
          manijas.invalidar();
          anotarCambio(registro, 'borro', section.title, { entidad: { tipo: 'Section', id: sectionId } });

          return {
            deleted: true,
            id: sectionId,
            title: section.title,
            note: 'Handles changed: call get_course_structure before using one.'
          };
        });
      }
    }),

    generate_course_plan: tool({
      description:
        'Generate a structured course plan with sections and lessons. Always use this when asked to design or plan a course. When the course already has content and the teacher asked to change PART of it, set scope to "changes" and list only the sections you touch, each item with its action/target/changes.',
      inputSchema: coursePlanParam,
      execute: async (args) => {
        return executeAgentTool('generate_course_plan', { orgId, userId, courseId, args }, async () => {
          const envelope = coursePlanParam.parse(args);
          // Las reglas «de la docente» que ella no escribió no entran al plan:
          // ni se le muestran como suyas ni le llegan a un escritor. Ver
          // `reglas-del-plan.ts`.
          const { teacherRules: reglasDeclaradas, ...planDeclarado } = envelope.plan;
          const reglasDelPlan = reglasQueDijoLaDocente(reglasDeclaradas, textosEscritosDeLaRonda);
          const avisoDeReglas = avisoDeReglasDescartadas(reglasDelPlan.descartadas);
          const plan = CoursePlanSchema.parse({ ...planDeclarado, teacherRules: reglasDelPlan.aceptadas });

          /**
           * Un plan de cambios nombra piezas que ya existen: se resuelven ACÁ.
           *
           * El momento es el punto. Un `target` que no apunta a nada no falla al
           * aprobar ni al construir: falla en silencio, y el docente aprueba una
           * orden que nunca se va a poder ejecutar. Resolverlo antes de que la
           * tarjeta se dibuje deja el error donde se puede corregir en un paso,
           * que es dentro de la misma ronda del modelo.
           */
          let atadura;

          if (plan.scope === 'changes') {
            const mapa = await manijas.mapa();
            const resolved: Array<{ title: string; handle: string; id: string }> = [];
            const unresolved: Array<{ title: string; target: string }> = [];

            const anotar = (titulo: string, valor: string, tipo: 'section' | 'lesson' | 'exercise') => {
              try {
                const id = resolverEnMapa(mapa, valor, tipo);
                const manija = mapa.manijaPorId.get(id);

                // Un UUID lo deja pasar `resolverEnMapa` sin mirar nada: si no
                // está en el mapa, es de otro curso o está inventado, y los dos
                // casos se contestan igual.
                if (!manija) {
                  unresolved.push({ title: titulo, target: valor });
                  return;
                }

                resolved.push({ title: titulo, handle: manija, id });
              } catch {
                unresolved.push({ title: titulo, target: valor });
              }
            };

            for (const seccion of plan.sections) {
              if (seccion.sectionId) anotar(seccion.title, seccion.sectionId, 'section');

              for (const item of seccion.items) {
                if ((item.action ?? 'create') === 'create') continue;
                if (item.target) anotar(item.title, item.target, item.type);
              }
            }

            /**
             * Un target que no resuelve ya no es un aviso: es una NEGATIVA.
             *
             * Era un aviso, y el aviso se ignoró: medido el 2026-09-22, el
             * modelo mandó el plan al docente igual y la orden quedó sin poder
             * ejecutarse. Un plan que nombra algo que no existe no se puede
             * construir, así que dibujarlo sólo sirve para que lo apruebe
             * alguien que no tiene cómo saberlo.
             */
            if (unresolved.length > 0) {
              return {
                ok: false as const,
                unresolved,
                note: 'Some targets of this plan do not name anything in this course, so the plan was NOT shown to the teacher. Call get_course_structure, take the right handles, and call generate_course_plan again with the same plan.'
              };
            }

            /**
             * Y un plan de cambios no puede CALLAR una pieza que el análisis
             * encontró.
             *
             * Medido el 2026-09-22: `analyze_source_changes` listó, además de la
             * sección que el docente nombró, otra lección, una pregunta de la
             * práctica y una del examen final con el valor viejo. La nota de la
             * herramienta lo decía con todas las letras («un ítem edit por cada
             * lección Y por cada ejercicio listado acá»). El modelo armó el plan
             * con la sección nombrada y nada más; se aprobó, se construyó 4/4, y
             * el curso quedó enseñando el valor nuevo en la sección 1 y el viejo
             * en la 2 y en el examen. Una nota no es un riel.
             *
             * El barrido se rehace acá contra el contenido de AHORA —no contra
             * el del momento del análisis— por lo mismo que lo rehace el ancla:
             * entre una cosa y la otra el curso pudo cambiar.
             */
            const sinCubrir = await piezasSinCubrir({
              mapa,
              tocados: new Set(resolved.map((fila) => fila.id))
            });

            if (sinCubrir.length > 0) {
              return {
                ok: false as const,
                uncovered: sinCubrir,
                note:
                  'The analysis found the old values in these pieces and your plan does not touch them, so the plan was NOT shown to the teacher: the course would teach the new value in one place and the old one in another. ' +
                  'Add an `edit` item for each (target = its handle) and call generate_course_plan again. ' +
                  'If the teacher explicitly asked to leave one of them alone, keep the item and set `skip: true` with the reason in `changes`.'
              };
            }

            /**
             * Y tampoco puede callar una FRASE que esta ronda ubicó.
             *
             * Medido el 2026-11-13: la docente señaló cinco frases y pidió
             * corregirlas; en dos corridas de tres el plan dejó una afuera
             * —en una, tocando otra lección del mismo tema— y el cierre dijo
             * «implementé los ajustes». Ver `ubicar-frases.ts`.
             */
            const frasesSinLugar = frasesFueraDelPlan({
              ubicadas: [...frasesUbicadasEnLaRonda.values()],
              tocados: new Set(resolved.map((fila) => fila.id))
            });

            if (frasesSinLugar.length > 0) {
              return {
                ok: false as const,
                statementsLeftOut: frasesSinLugar.map(({ statement, passage }) => ({
                  statement,
                  lesson: manijaDe(mapa, passage.lessonId),
                  title: passage.title,
                  ...(passage.blockId ? { blockId: passage.blockId } : {}),
                  text: passage.text
                })),
                note:
                  'You located these statements in the course and your plan has no item for the lesson where each one was found, so the plan was NOT shown to the teacher: she asked about all of them and would believe all were handled. ' +
                  'Add one item per lesson listed here (target = its handle) and call generate_course_plan again: `edit` if the passage says what has to be corrected, or `skip: true` with the reason in `changes` if you read the passage and it does not actually say the statement, or the teacher asked to leave it.'
              };
            }

            atadura = { resolved };
          }

          // Cobertura: cuáles de estas lecciones tienen material atrás y cuáles
          // no. Se mide ACÁ, con el plan todavía sin construir, porque es el
          // único momento en que la respuesta puede ser "no la escribas".
          //
          // Nunca falla el plan: si las fuentes no se pueden listar, el plan
          // sale igual y sin aviso. Un plan es demasiado caro de rehacer como
          // para perderlo por una consulta que no anduvo.
          let cobertura;
          try {
            const fuentes = await listCourseSources(courseId);
            // Sólo lo que se va a ESCRIBIR de cero. Una lección que ya existe y
            // que el plan manda retocar no necesita declarar de qué fuente sale:
            // salió de la que la escribió, y pedírselo devolvería una lista de
            // huérfanas que no se pueden arreglar sin reescribirlas.
            //
            // Las fuentes van CON su texto: además de ver si la fuente
            // declarada existe, se mide si trata el tema. Una que sólo lo nombra
            // en un temario no alcanza para escribir la lección, y la docente
            // tiene que enterarse antes de aprobar. Ver `prosaDelTema`.
            const items = plan.sections
              .flatMap((section) => section.items)
              .filter((item) => (item.action ?? 'create') === 'create');
            const medida = medirCobertura(items, fuentes);
            const aviso = avisoDeCobertura(medida, fuentes.length);

            if (aviso) {
              cobertura = {
                sourcesAttached: fuentes.length,
                lessonsWithSource: medida.cubiertas,
                lessonsWithoutSource: medida.sinFuente,
                ...(medida.debiles.length > 0
                  ? {
                      lessonsWithWeakSource: medida.debiles.map((debil) => ({
                        lesson: debil.item,
                        sources: debil.fuentes,
                        charactersOnTopic: debil.prosa
                      }))
                    }
                  : {}),
                ...(medida.fuentesInexistentes.length > 0
                  ? { citedSourcesThatDoNotExist: medida.fuentesInexistentes }
                  : {}),
                note: aviso
              };
            }
          } catch (error) {
            console.error('[agent-tool] no se pudo medir la cobertura del plan:', error);
          }

          return {
            ...plan,
            ...(cobertura ? { coverage: cobertura } : {}),
            ...(atadura ?? {}),
            ...(avisoDeReglas ? { teacherRulesNote: avisoDeReglas } : {})
          };
        });
      }
    }),

    /**
     * Qué del curso deja viejo un documento nuevo.
     *
     * Es de LECTURA: no cambia nada, propone. Lo que devuelve es el insumo del
     * plan de cambios, y lo que guarda es lo que después le permite al servidor
     * medir si la orden se cumplió — ver `cambios-de-fuente.ts`.
     */
    analyze_source_changes: tool({
      description:
        'Compare a NEW source document against everything this course already says, and get back the list of facts it changes: the old value, the new one, why, and exactly where the old one still is (which lesson, which block, which question). Call this FIRST when the teacher uploads a document that updates the course, BEFORE proposing a plan — then propose a change plan with one edit item per lesson or exercise listed here. It changes nothing on its own.',
      inputSchema: analyzeSourceChangesParam,
      execute: async (args) => {
        return executeAgentTool('analyze_source_changes', { orgId, userId, courseId, args }, async () => {
          if (!analizarCambios) {
            throw new Error('Source analysis is unavailable on this turn.');
          }

          const fuentes = await documentosDelCurso();
          const fuente = buscarFuente(args.sourceId, fuentes);

          if (!fuente) {
            throw new Error(
              `No source called "${args.sourceId}" belongs to this course. Copy an id or a file name from the "## Course Sources — index" list — do not invent one.`
            );
          }

          if (!fuente.text.trim()) {
            throw new Error(
              `"${fuente.fileName}" has no readable text, so there is nothing to compare. Tell the teacher the file could not be read.`
            );
          }

          const [estado, mapa] = await Promise.all([estadoDelContenido(courseId, locale), manijas.mapa()]);
          const mapeadas = [...mapa.sections.flatMap((s) => s.lessons), ...mapa.unfiled.lessons];
          const lecciones = mapeadas
            .map((leccion) => ({
              id: leccion.id,
              handle: leccion.manija,
              title: leccion.title,
              html: estado.textoPorLeccion.get(leccion.id) ?? ''
            }))
            .filter((leccion) => leccion.html.trim().length > 0);

          if (lecciones.length === 0) {
            return {
              source: fuente.fileName,
              changes: [],
              note: 'This course has no written lessons in this language yet, so nothing can be out of date. Build it from this source instead of updating it.'
            };
          }

          const { cambios, descartados: sinRespaldoEnLaFuente = [] } = await analizarCambios({
            fuenteNueva: { fileName: fuente.fileName, text: fuente.text },
            lecciones: lecciones.map((leccion) => ({
              handle: leccion.handle,
              title: leccion.title,
              text: textoDeLeccion(leccion.html)
            }))
          });

          // El barrido: el modelo dice QUÉ cambió, el servidor dice DÓNDE está.
          // Un valor que no aparece en ninguna parte se descarta acá — es la
          // mitad determinista, y es lo que impide que una orden de edición
          // mande a cambiar algo que el curso nunca dijo.
          const preguntas = [...estado.preguntasPorEjercicio.values()].flat();
          const ocurrencias = barrerValores({
            // Con la clave y su contexto: la frase larga de la lección no
            // aparece en las preguntas, que dicen el mismo dato con otras
            // palabras. Ver `cambios-de-fuente.ts`.
            valores: cambios.map(valorDelCambio),
            lecciones: lecciones.map((leccion) => ({
              id: leccion.id,
              title: leccion.title,
              content: leccion.html
            })),
            preguntas
          });

          const conLugar = cambios
            .map((cambio) => ({
              cambio,
              donde: ocurrencias.filter((o) => o.valorViejo === cambio.valorViejo.trim())
            }))
            .filter((fila) => fila.donde.length > 0);

          await guardarAnalisisDeFuente({
            ...runScope,
            sourceId: fuente.id,
            fileName: fuente.fileName,
            cambios: conLugar.map((fila) => fila.cambio)
          }).catch((error: unknown) =>
            console.error('[analyze_source_changes] no se pudo guardar el análisis:', error)
          );

          /**
           * Todo lo que el servidor NO pudo sostener, con su motivo.
           *
           * Las dos mitades juntas y en una sola lista: el valor viejo que no
           * está en ninguna parte del curso (la orden sería incumplible) y el
           * valor nuevo que no está en el documento (el curso terminaría
           * diciendo algo que la fuente no dice). Antes era un número suelto, y
           * un número no le dice al modelo cuál de sus cambios no usar.
           */
          const conLugarPorValor = new Set(conLugar.map((fila) => fila.cambio.valorViejo));
          const descartados = [
            ...sinRespaldoEnLaFuente.map((descartado) => ({
              old: descartado.valorViejo,
              new: descartado.valorNuevo,
              reason: descartado.motivo
            })),
            ...cambios
              .filter((cambio) => !conLugarPorValor.has(cambio.valorViejo))
              .map((cambio) => ({
                old: cambio.valorViejo,
                new: cambio.valorNuevo,
                reason: `the old value "${cambio.valorViejo}" is nowhere in this course`
              }))
          ];

          return {
            source: fuente.fileName,
            changes: conLugar.map((fila) => ({
              old: fila.cambio.valorViejo,
              new: fila.cambio.valorNuevo,
              why: fila.cambio.motivo,
              occurrences: fila.donde.map((ocurrencia) => ({
                handle: manijaDe(mapa, ocurrencia.lessonId ?? ocurrencia.exerciseId ?? ''),
                ...(ocurrencia.blockId ? { blockId: ocurrencia.blockId } : {}),
                ...(ocurrencia.questionId !== undefined ? { questionId: ocurrencia.questionId } : {}),
                text: ocurrencia.texto
              }))
            })),
            ...(descartados.length > 0
              ? {
                  discarded: descartados,
                  discardedNote:
                    `${descartados.length} proposed change(s) were dropped because the server could not find them: ` +
                    'do NOT put them in the plan and do not mention them as facts. If you believe one of them is real, ' +
                    'quote the sentence of the document that states it and say so to the teacher.'
                }
              : {}),
            note:
              conLugar.length === 0
                ? 'This document changes nothing the course already says. Tell the teacher that, and do not propose a plan.'
                : 'Propose a change plan (generate_course_plan with scope "changes"): one edit item per lesson AND one per exercise listed here, with target = its handle and `changes` saying what replaces what. An occurrence with a questionId is a question that still teaches the old value — the exercise needs its own edit item, or the course will teach the new value and test the old one. The server will attach these replacements to the plan and check they are really gone.'
          };
        });
      }
    }),

    /**
     * La salida declarada para un «todavía está» que el servidor no puede
     * resolver.
     *
     * ── Qué se midió ────────────────────────────────────────────────────────
     *
     * 2026-09-22. Un cambio pedía reemplazar «2 horas» con el contexto `["P2",
     * "primera respuesta"]`. La lección de escalamiento dice, legítimamente,
     * «Incidente P1 (Crítica) … Sin resolver a las 2 horas … Incidente P2
     * (Alta)»: un diagrama, todo en un bloque y sin puntos. El `P2` queda a
     * menos de 160 caracteres de esa «2 horas» que es del P1, así que el
     * barrido dice «todavía está» y el ítem no se puede dar por hecho NUNCA.
     * Costó dos rondas (260 s), dos `replace_lesson_block` que no cambiaron
     * nada, y al final el modelo escribió «2 h» en lugar de «2 horas» para que
     * el riel se callara: deformó una frase correcta para salir del bucle.
     *
     * Se probaron sobre el texto real la heurística de distancia y la de
     * oración: en ese diagrama el P2 está MÁS cerca que el P1. Ninguna regla
     * determinista los distingue ahí; sólo el modelo puede, y no tenía cómo
     * decirlo.
     *
     * ── Qué comprueba el servidor antes de aceptarla ────────────────────────
     *
     * Que el ítem exista en el registro, que sea una orden de cambio y que su
     * contenido YA haya cambiado respecto de la línea de base. Sin lo último
     * esto sería un botón de «dar por hecho» sin editar nada, que es peor que
     * el bucle: primero hay que haber hecho el cambio.
     */
    /**
     * Una regla o una corrección de la docente, guardada para todo el curso.
     *
     * ── Por qué ──────────────────────────────────────────────────────────────
     *
     * Las reglas vivían en el plan aprobado de una conversación, y las dichas
     * después del plan en ningún lado: el asistente contestaba «Regla
     * registrada» y el chat siguiente escribía contra ella (2026-11-11). Ver
     * `reglas-del-curso.ts` en `@cio/db`.
     *
     * Exige las palabras de la docente por lo mismo que `update_plan`: una
     * regla que gana sobre las fuentes en todo el curso no puede ser algo que
     * el modelo dedujo. Se midió un plan con dos «reglas de la docente» que la
     * docente nunca había dicho.
     */
    remember_teacher_rule: tool({
      description:
        'Save, for THIS COURSE and every future conversation about it, something the teacher told you: a standing rule about how the course is written (kind "rule"), or a fact she corrected that the source documents state differently (kind "correction"). Call it in the same round she says it, BEFORE you tell her it is noted — a rule you only acknowledge in chat is lost when she opens another chat. Pass her exact words in teacherWords: the server checks them against her messages and refuses otherwise. Not for one-off requests about a single lesson ("make this one shorter").',
      inputSchema: rememberTeacherRuleParam,
      execute: async (args) => {
        return executeAgentTool('remember_teacher_rule', { orgId, userId, courseId, args }, async () => {
          if (!lasEscribioLaDocente(args.teacherWords, textosDeLaDocenteDeLaRonda)) {
            throw new Error(
              "Those words are not in any of the teacher's messages in this conversation. Copy her EXACT words — the sentence where she states this rule or corrects this fact. If she did not say it, do not save it."
            );
          }

          const guardadas = await guardarReglasDelCurso({
            courseId,
            reglas: [{ kind: args.kind, rule: args.rule, teacherWords: args.teacherWords }],
            createdBy: userId,
            conversationId
          });

          if (guardadas.length === 0) {
            return {
              saved: false,
              alreadyKnown: true,
              note: 'This course already has that rule (or the teacher withdrew it before). Nothing changed.'
            };
          }

          anotarCambio(registro, 'guardo_regla', args.rule);

          return {
            saved: true,
            id: guardadas[0].id.slice(0, 8),
            kind: args.kind,
            rule: args.rule,
            note:
              args.kind === 'correction'
                ? 'Saved for the whole course: from the next round on, you, the writers and the source check all receive it. It does NOT change what is already written: lessons or questions that state the older version still do. Fix the ones the teacher asked about, and tell her which other lessons or questions still state the old fact (search for it) — a question whose correct answer is the old fact will grade learners wrong.'
                : 'Saved for the whole course: from the next round on, you and the writers receive it in every conversation. In THIS round the writers do not have it yet: put it in every brief you send. It does not change what is already written.'
          };
        });
      }
    }),

    forget_teacher_rule: tool({
      description:
        'Withdraw a rule or correction saved for this course, because the TEACHER said it no longer applies or replaced it. Pass the id shown in brackets beside it in your context, and her exact words. If she replaced it, call remember_teacher_rule with the new one too.',
      inputSchema: forgetTeacherRuleParam,
      execute: async (args) => {
        return executeAgentTool('forget_teacher_rule', { orgId, userId, courseId, args }, async () => {
          if (!lasEscribioLaDocente(args.teacherWords, textosDeLaDocenteDeLaRonda)) {
            throw new Error(
              "Those words are not in any of the teacher's messages in this conversation. Copy her EXACT words — the sentence where she withdraws this rule. If she did not ask for it, leave the rule."
            );
          }

          const pedida = args.id.trim().toLowerCase();
          const vigentes = (await reglasDelCurso(courseId)).filter((regla) => regla.id.startsWith(pedida));

          if (vigentes.length !== 1) {
            throw new Error(
              vigentes.length === 0
                ? `No rule of this course has an id starting with "${args.id}". Copy the id in brackets beside the rule in your context.`
                : `More than one rule matches "${args.id}". Copy the whole id shown in brackets.`
            );
          }

          await retirarReglaDelCurso(courseId, vigentes[0].id);
          anotarCambio(registro, 'retiro_regla', vigentes[0].rule);

          return {
            withdrawn: true,
            rule: vigentes[0].rule,
            note: 'It no longer applies to this course. What was written while it applied is unchanged.'
          };
        });
      }
    }),

    /**
     * La docente cambia de idea a mitad de la construcción, y el plan se entera.
     *
     * ── Por qué ──────────────────────────────────────────────────────────────
     *
     * El plan aprobado era inmutable hasta otra aprobación entera: si ella decía
     * «el examen final sólo de los módulos 1 y 2», el plan seguía diciendo
     * «cinco bloques», y cada ronda le pasaba ese JSON al modelo como la fuente
     * canónica. Ver `plan-vivo.ts` y el incidente del examen final (2026-11-07).
     *
     * ── Por qué exige sus palabras ───────────────────────────────────────────
     *
     * Sacar ítems es también la forma más barata de «terminar» un plan. Que la
     * enmienda tenga que citar algo que ELLA escribió —comprobado acá contra sus
     * mensajes, no confiado al modelo— es lo que la hace una decisión suya.
     */
    update_plan: tool({
      description:
        'Change the approved plan WHILE it is being built, because the TEACHER decided something: remove an item or a whole section she no longer wants, or change what an item must be. Pass her exact words in teacherWords — the server checks them against her messages and refuses otherwise. Call it BEFORE acting on her request (then do what she asked). Removed items show as ➖ in Plan Progress and are never built. Only for her decisions: never to shrink the plan on your own, and never when no plan is being built.',
      inputSchema: updatePlanParam,
      execute: async (args) => {
        return executeAgentTool('update_plan', { orgId, userId, courseId, args }, async () => {
          if (!planEnConstruccion) {
            throw new Error(
              'There is no plan being built in this conversation (it was finished, or never approved), so there is nothing to update. Do what the teacher asks directly.'
            );
          }

          if (!lasEscribioLaDocente(args.teacherWords, textosDeLaDocenteDeLaRonda)) {
            throw new Error(
              "Those words are not in any of the teacher's messages in this conversation. Copy her EXACT words — the sentence where she asks for this change. If she did not ask for it, do not change the plan."
            );
          }

          const registroDelPlan = await readPlanRegistry(runScope);
          const porClave = new Map(registroDelPlan.map((fila) => [fila.key, fila] as const));

          // Todo se valida antes de escribir nada: una enmienda a medias dejaría
          // un plan que no es ni el de antes ni el que ella pidió.
          for (const cambio of args.changes) {
            const fila = porClave.get(cambio.planKey);

            if (!fila) {
              throw new Error(
                `No plan item with key "${cambio.planKey}". Copy the [key] the Plan Progress block shows beside the item — do not invent one.`
              );
            }
            if (cambio.action === 'change' && fila.kind === 'section') {
              throw new Error(
                `"${cambio.planKey}" is a section: a section cannot be "changed". Change its items one by one, or remove it.`
              );
            }
            if (cambio.action === 'change' && !cambio.description?.trim()) {
              throw new Error(`"change" needs the new description for "${cambio.planKey}": what to build now.`);
            }
          }

          const palabras = args.teacherWords.trim();
          const at = new Date().toISOString();
          const actualizados: Array<{ key: string; title: string; action: 'remove' | 'change' }> = [];

          for (const cambio of args.changes) {
            const fila = porClave.get(cambio.planKey)!;

            await enmendarItemDelPlan({
              ...runScope,
              planKey: cambio.planKey,
              enmienda:
                cambio.action === 'remove'
                  ? { accion: 'sacar', palabras, at }
                  : { accion: 'cambiar', descripcion: cambio.description!.trim(), palabras, at }
            });
            anotarCambio(registro, cambio.action === 'remove' ? 'saco_del_plan' : 'cambio_el_plan', fila.title);
            actualizados.push({ key: cambio.planKey, title: fila.title, action: cambio.action });
          }

          return {
            updated: actualizados,
            note:
              'The plan now says this, and Plan Progress will show it from the next step on: removed items as ➖ (never build them), changed items with the new description. Tell the teacher in one sentence what changed in the plan, then do what she asked.'
          };
        });
      }
    }),

    confirm_change_applied: tool({
      description:
        'Declare that a change-plan item is done even though the Plan Progress still finds the old value, because the remaining occurrences belong to a DIFFERENT rule or context than the one the source changed (for example a "2 horas" that is the P1 deadline, not the P2 one the new document changed). The server cannot tell those apart; you can. It accepts this only for an item you have already edited in this conversation, and records your reason next to the item so the teacher sees it was a judgement, not a measurement. Never rewrite a correct sentence just to make the check go quiet, and never use this instead of making a change you have not made.',
      inputSchema: confirmChangeAppliedParam,
      execute: async (args) => {
        return executeAgentTool('confirm_change_applied', { orgId, userId, courseId, args }, async () => {
          const registroDelPlan = await readPlanRegistry(runScope);
          const entrada = registroDelPlan.find((fila) => fila.key === args.planKey);

          if (!entrada) {
            throw new Error(
              `No plan item with key "${args.planKey}". Copy the [key] the Plan Progress block shows beside the item — do not invent one.`
            );
          }

          if (!entrada.action || entrada.action === 'create') {
            throw new Error(
              `Plan item "${args.planKey}" is not a change order (it is a ${entrada.action ?? 'create'} item), so there is nothing to confirm. Build it instead.`
            );
          }

          if (!entrada.entityId || !entrada.baseline) {
            throw new Error(
              `Plan item "${args.planKey}" has no baseline recorded, so the server cannot tell whether you changed anything. Make the edit the Plan Progress asks for.`
            );
          }

          const estado = await estadoDelContenido(courseId, locale);
          const hashActual =
            entrada.kind === 'lesson'
              ? estado.hashPorLeccion.get(entrada.entityId)
              : estado.hashPorEjercicio.get(entrada.entityId);

          if (hashActual === undefined || hashActual === entrada.baseline.contentHash) {
            throw new Error(
              `Nothing was recorded: "${entrada.title}" is byte-for-byte what it was when the plan was approved, so there is no change to confirm. Make the edit the Plan Progress asks for first; this tool is only for the occurrences that legitimately stay behind afterwards.`
            );
          }

          const guardado = await confirmarItemDelPlan({ ...runScope, planKey: args.planKey, reason: args.reason });

          if (!guardado) {
            throw new Error(
              `No plan item with key "${args.planKey}" in this conversation's registry. Copy the [key] from the Plan Progress block.`
            );
          }

          return {
            ok: true as const,
            planKey: args.planKey,
            title: entrada.title,
            note: 'Recorded. The Plan Progress will show this item as done, with your reason beside it so the teacher can see it was your judgement.'
          };
        });
      }
    }),

    ask_template_questions: tool({
      description:
        'Render a structured questionnaire card to the teacher. Pause until the teacher submits via metadata.template.action submit_template_answers or skips via skip_template_form.',
      inputSchema: askTemplateQuestionsParam,
      execute: async (args) => {
        return executeAgentTool(
          'ask_template_questions',
          { orgId, userId, courseId, args },
          async () =>
            ({
              awaiting_user: true as const,
              templateId: args.templateId,
              title: args.title,
              description: args.description,
              fields: args.fields
            }) as const
        );
      }
    }),

    ask_discovery_questions: tool({
      description:
        'Render a dynamic discovery questionnaire card to the teacher (your own labels/options, rendered as-is) to gather missing course requirements before planning. Pause until the teacher submits via metadata.discovery.action submit_discovery_answers or skips via skip_discovery_form.',
      inputSchema: askDiscoveryQuestionsParam,
      execute: async (args) => {
        return executeAgentTool(
          'ask_discovery_questions',
          { orgId, userId, courseId, args },
          async () =>
            ({
              awaiting_user: true as const,
              title: args.title,
              intro: args.intro,
              formId: args.formId,
              fields: args.fields
            }) as const
        );
      }
    }),

    fetch_documentation_url: tool({
      description:
        'Fetch a public documentation URL via Jina Reader. Returns markdown wrapped as untrusted external content plus same-origin links for follow-up fetches. When the page is private (a sign-in screen) or has no readable text, the result says so with `readable: false`: do not retry that link — ask the teacher to upload the document instead.',
      inputSchema: fetchDocumentationUrlParam,
      execute: async (args) => {
        return executeAgentTool('fetch_documentation_url', { orgId, userId, courseId, args }, async () => {
          try {
            return await fetchDocumentationUrl({
              url: args.url,
              orgId,
              courseId,
              priorMessages
            });
          } catch (error) {
            /**
             * Un muro de inicio de sesión o una página vacía no es un error
             * para reintentar: es un documento que no se puede leer así.
             *
             * Medido en producción: la planilla privada de una docente entró
             * como fuente del curso con la pantalla de «Sign in» adentro. Ahora
             * la lectura lo detecta y tira un 422 con su código; acá se le
             * explica al constructor qué hacer, en vez de pasarle el error
             * crudo —que invita a probar de nuevo el mismo enlace—. Se devuelve
             * como resultado y no como falla por lo mismo que la negativa del
             * escritor: reintentar contra lo mismo no cambia nada.
             */
            if (
              error instanceof AppError &&
              (error.code === 'SOURCE_NEEDS_LOGIN' || error.code === 'SOURCE_UNREADABLE')
            ) {
              return {
                url: args.url,
                readable: false,
                code: error.code,
                note:
                  error.code === 'SOURCE_NEEDS_LOGIN'
                    ? 'This link did not return the document: it shows a sign-in screen (it is private or restricted to an organization), so nothing was read. Do not use it as material and do not try the same link again. Ask the teacher, in their language, to upload the document itself in Sources (a spreadsheet or a Google document can be downloaded as PDF), or to share it as "anyone with the link can view" and add it again.'
                    : 'This page has no readable text, so nothing was read. Do not use it as material and do not try the same link again. If the teacher has this content as a file, ask them, in their language, to upload it in Sources.'
              };
            }

            throw error;
          }
        });
      }
    }),
    /**
     * Finding material, as opposed to reading material you were handed.
     *
     * Runs on Gemini's Grounding with Google Search, but returns links only —
     * titles, URLs and snippets. Reading one is a separate
     * `fetch_documentation_url` call, which is what keeps a single code path
     * between a URL and course material: the 7-day cache, the SSRF guard and the
     * untrusted-content wrapper all live there.
     */
    search_web: tool({
      description:
        'Search the web for pages about a topic. Returns titles, URLs and snippets only — call fetch_documentation_url on a result to read it. Use when you need material the teacher has not supplied.',
      inputSchema: searchWebParam,
      execute: async (args) => {
        return executeAgentTool('search_web', { orgId, userId, courseId, args }, async () => {
          const results = await searchWeb({ query: args.query, limit: args.limit ?? 5 });

          return { query: args.query, results };
        });
      }
    })
  };

  // De a una por lección: cinco reemplazos de bloque mandados en el mismo paso
  // se pisaban entre sí y cuatro se perdían. Ver `fila-por-leccion.ts`.
  const deAUnaPorLeccion = conFilaPorLeccion(herramientas, (valor) => manijas.leccion(valor));

  return _options?.presupuesto ? conAvisoDePresupuesto(deAUnaPorLeccion, _options.presupuesto) : deAUnaPorLeccion;
}
