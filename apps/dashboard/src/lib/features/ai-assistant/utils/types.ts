import type { UIMessage } from 'ai';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import type { CourseTemplateId } from '@cio/ai-assistant';

export interface UploadedDocument {
  id: string;
  name: string;
  /**
   * Where the attachment came from, which decides whether it survives a turn.
   *
   * - `course_source`: pinned in the course's Sources panel. STICKY — it stays
   *   attached across turns so the material is in context for the whole plan →
   *   build flow. Dropping it after turn 1 meant the agent reached
   *   `generate_course_plan` holding only a short summary of the document.
   * - `one_off`: a file the teacher attached to a single message. Cleared once
   *   that message is answered, as before.
   */
  origin: 'course_source' | 'one_off';
}

export interface AiAssistantMessageAttachment {
  documentId: string;
  name: string;
  /**
   * Every document this message carries, when there is more than one.
   *
   * The course wizard accepts up to 10 files, but a message can only feature
   * one as *the* attachment (it is what the chip shows and what gets full-text
   * treatment). The rest used to be dropped on the floor: they were uploaded,
   * counted, listed back to the teacher — and then never referenced again, so
   * they were neither persisted as course sources nor read by the agent.
   *
   * `documentId` stays the primary one so nothing downstream changes shape.
   */
  documentIds?: string[];
}

// ─── Sources (course documents attached to chat conversations) ────────────────

/**
 * Metadata-only record for a document attached to the AI assistant for this
 * course. Returned by GET /agent/documents — the full text body is NOT
 * included; the chat loader reads it directly from DB when it actually needs
 * to inject the context.
 */
export interface CourseSource {
  id: string;
  conversationId: string;
  courseId: string;
  assetId: string | null;
  /**
   * La direccion de la pagina, cuando la fuente salio de la web. Con esto la
   * lista de fuentes se puede volver a la pagina original de un clic.
   */
  sourceUrl: string | null;
  /**
   * Enlace FIRMADO y temporal para bajar el archivo original, cuando lo subio
   * alguien. Lo firma el servidor al listar: el almacenamiento no es publico,
   * asi que no hay una direccion fija que se pueda guardar. Si el enlace se
   * vence, alcanza con volver a abrir el panel.
   */
  downloadUrl: string | null;
  fileName: string;
  mimeType: string;
  wordCount: number;
  pageCount: number | null;
  /**
   * Como la va a leer el asistente, decidido por el tamaño del texto guardado:
   *
   * - `too_small`  — por debajo del mínimo del proveedor. Nunca es una unidad
   *                  de caché propia: viaja entera en cada consulta.
   * - `cache`      — bastante grande como para que el proveedor la sirva desde
   *                  su caché cuando el asistente la use.
   * - `over_limit` — pasa el techo de material del curso y se lee recortada.
   *
   * Es una PREDICCIÓN por tamaño, disponible apenas se carga la fuente. No
   * confundir con `DocumentCacheStatus.cached`, que es una OBSERVACIÓN: sólo
   * existe después de un turno de chat que el proveedor facturó como lectura
   * de caché. Los dos hacen falta para no prometer un descuento que todavía no
   * pasó.
   */
  cacheEligibility: CacheEligibility;
  createdAt: string;
}

/** Ver `CourseSource.cacheEligibility`. Espeja la política del servidor. */
export type CacheEligibility = 'too_small' | 'cache' | 'over_limit';

export type CourseSourceMimeType =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  | 'application/vnd.ms-excel.sheet.macroEnabled.12';

export interface CourseSourcesListSuccess {
  success: true;
  data: CourseSource[];
}

export interface CourseSourceDeleteSuccess {
  success: true;
  data: { id: string; assetId: string | null };
}

export type ListCourseSourcesRequest = typeof classroomio.agent.documents.$get;
export type DeleteCourseSourceRequest = (typeof classroomio.agent.documents)[':documentId']['$delete'];

/**
 * Per-document cache status surfaced by the Sources panel.
 *
 * For the Anthropic-compatible provider the honest fields are `observedAt` /
 * `lastCacheReadTokens`: when the provider last billed us for cached reads
 * covering this material, and how big that read was. There is no cache-status
 * endpoint to ask, so `secondsRemaining` there was only ever a guess about
 * someone else's eviction policy — and it guessed short, hiding a cache that
 * production data shows serving reads 20 minutes apart.
 *
 * `secondsRemaining` remains meaningful for Gemini, whose cache we own and rent.
 */
export interface DocumentCacheStatus {
  documentId: string;
  cached: boolean;
  provider: 'gemini' | 'anthropic' | null;
  expireAt: string | null;
  secondsRemaining: number | null;
  observedAt: string | null;
  observedSecondsAgo: number | null;
  lastCacheReadTokens: number | null;
}

export type GetCacheStatusRequest = (typeof classroomio.agent.documents)[':documentId']['cache-status']['$get'];
export type RereadSourceRequest = (typeof classroomio.agent.documents)[':documentId']['reread']['$post'];
export type ReconcileSourcesRequest = typeof classroomio.agent.documents.reconcile.$post;
export type AddUrlSourceRequest = typeof classroomio.agent.documents.url.$post;

export interface AiAssistantMessageTokenUsage {
  // BILLING figures: aggregated across every step of the round, so a turn that
  // made 3 tool calls over a big document reports ~3x the document.
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /**
   * Input size of the LAST request sent to the provider — i.e. how full the
   * context window is. Must not be confused with `promptTokens`: using the
   * billing total as occupancy made a fresh conversation read 100% full.
   * Optional: absent on messages persisted before this field existed.
   */
  contextTokens?: number;
  /**
   * What `contextTokens` is made of. Only `conversationTokens` can be reclaimed
   * by compacting — the sources are re-sent in full every turn by design, so a
   * near-full gauge does not on its own mean compaction will help.
   */
  contextBreakdown?: {
    systemTokens: number;
    sourcesTokens: number;
    turnContextTokens: number;
    conversationTokens: number;
    overheadTokens: number;
  };
  // Optional breakdown reported by the provider (present for Gemini/Anthropic).
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export type AiAssistantMessageContinuation =
  | {
      // The run hit the per-round step cap; more work may remain.
      reason: 'step_limit';
      maxSteps: number;
      finishReason?: string;
    }
  | {
      // The model stopped but the approved plan still has missing/empty items
      // (server compared plan vs live course). Drives the "Continue" button even
      // when the model wrongly claimed completion.
      reason: 'incomplete_plan';
      pendingCount: number;
      emptyCount: number;
      finishReason?: string;
    }
  | {
      // The reply was cut off at the output-token ceiling. Can happen on the very
      // first step with no tool calls, so neither of the cases above catches it.
      reason: 'output_limit';
      finishReason?: string;
    };

export type AiAssistantTemplateMetadata =
  | { id: CourseTemplateId }
  | { action: 'submit_template_answers'; templateId: CourseTemplateId; answers: Record<string, string> }
  | { action: 'skip_template_form'; templateId: CourseTemplateId };

export type AiAssistantDiscoveryMetadata =
  | { action: 'submit_discovery_answers'; formId: string; answers: Record<string, string> }
  | { action: 'skip_discovery_form'; formId: string };

export interface AiAssistantCompactionMetadata {
  compactedAt: string;
  originalMessageCount: number;
}

/**
 * `request_plan_changes` hace que el servidor obligue al agente a devolver un
 * plan nuevo en vez de contestar en prosa (ver `plan-revision.ts` en la API).
 */
export type AiAssistantPlanMetadata =
  | { action: 'implement_course_plan'; payload?: unknown }
  | { action: 'request_plan_changes' };

/**
 * Build progress as measured by the server: the approved plan reconciled against
 * the live course after the round's writes landed.
 *
 * This replaces the checklist that used to be drawn from the model's own
 * `update_course_todo_list` output. That number was a self-report — it read 1/32
 * while ten lessons already existed — because keeping it current cost the model a
 * tool call per item out of a 40-step budget, so it stopped paying.
 */
export interface AiAssistantPlanProgressItem {
  /** Plan-registry key (`s1`, `s1.2`); empty for plans created before the registry. */
  key: string;
  kind: 'section' | 'lesson' | 'exercise';
  title: string;
  /**
   * `empty` = the row exists but has no content / no questions yet.
   * `removed` = fuera del plan por decisión de la docente: lo sacó con sus
   * palabras, o se construyó y después se borró. No es un pendiente.
   */
  status: 'done' | 'empty' | 'missing' | 'removed';
  /** Sólo en `removed`: por qué salió. */
  removed?: { by: 'teacher'; words: string } | { by: 'deleted' };
  /**
   * El ítem se da por hecho porque el asistente lo declaró, con este motivo.
   *
   * Sólo aparece en un plan de cambios, cuando el barrido del servidor sigue
   * encontrando el valor viejo y el asistente explicó que lo que queda es de
   * otra regla. Ver `confirm_change_applied` en la API.
   */
  confirmed?: string;
}

export interface AiAssistantPlanProgress {
  total: number;
  completed: number;
  pendingCount: number;
  emptyCount: number;
  items: AiAssistantPlanProgressItem[];
}

export interface AiAssistantMessageMetadata {
  attachment?: AiAssistantMessageAttachment;
  /** Cuánto trabajó la ronda, medido por el servidor. Ausente en mensajes viejos. */
  durationMs?: number;
  /** Cuándo terminó la respuesta, sellado por el servidor. Es la hora que se ve debajo. */
  finishedAt?: string;
  /** Cuándo mandó el mensaje la docente, sellado al mandarlo. Ausente en mensajes viejos. */
  sentAt?: string;
  tokenUsage?: AiAssistantMessageTokenUsage;
  planProgress?: AiAssistantPlanProgress;
  /**
   * Lo que el SERVIDOR vio cambiar en la ronda, en líneas ya escritas.
   *
   * Va al lado del relato del asistente, no en su lugar. Medido en un solo día:
   * dijo haber escrito una lección con un id inexistente, haber eliminado seis
   * menciones cuando eliminó cuatro, se atribuyó diagramas que ya estaban, y
   * cerró con «era la única lección donde figuraba» después de editar cinco.
   */
  roundChanges?: string[];
  /**
   * Lo que el mensaje dice haber cambiado y el servidor NO vio cambiar en esta
   * ronda. Medido (2026-11): «se actualizaron las preguntas del cuestionario»
   * en una ronda que no tocó ninguna pregunta. Ver `afirmaciones-sin-cambio.ts`.
   */
  unverifiedClaims?: { pieces: string[]; questions: boolean };
  /**
   * Las lecciones que ya tenían contenido, que esta ronda reescribió enteras y
   * que el mensaje no menciona. Ver `reescrituras-sin-decir.ts`.
   */
  unreportedRewrites?: Array<{ id?: string; title: string }>;
  /**
   * Las preguntas que esta ronda dejó sin fundamento: una edición sacó la
   * frase de la lección en la que se basaban. Ver `preguntas-a-revisar.ts`.
   */
  questionsToReview?: Array<{ exercise: string; question: string }>;
  /** La ronda cerró por el «Detener» de la docente, después del paso en curso. */
  stoppedByTeacher?: boolean;
  continuation?: AiAssistantMessageContinuation;
  template?: AiAssistantTemplateMetadata;
  discovery?: AiAssistantDiscoveryMetadata;
  plan?: AiAssistantPlanMetadata;
  compaction?: AiAssistantCompactionMetadata;
}

export type AiAssistantMessage = UIMessage<AiAssistantMessageMetadata>;

export type AgentStatusRequest = typeof classroomio.agent.status.$get;
export type AgentStatusSuccess = Extract<InferResponseType<AgentStatusRequest>, { success: true }>;
export type AgentStatusData = AgentStatusSuccess['data'];

export type AgentUsageRequest = typeof classroomio.agent.usage.$get;
export type AgentUsageSuccess = Extract<InferResponseType<AgentUsageRequest>, { success: true }>;
export type AgentUsageData = AgentUsageSuccess['data'];

export type AgentHistoryGetRequest = typeof classroomio.agent.history.$get;
export type AgentHistoryGetSuccess = Extract<InferResponseType<AgentHistoryGetRequest>, { success: true }>;
export type AgentHistoryData = AgentHistoryGetSuccess['data'];

export type AgentConversationSummary = AgentHistoryData[number];

export type AgentConversationRequest = (typeof classroomio.agent.history)[':conversationId']['$get'];
export type AgentConversationSuccess = Extract<InferResponseType<AgentConversationRequest>, { success: true }>;
export type AgentConversation = Omit<AgentConversationSuccess['data'], 'messages'> & {
  messages: AiAssistantMessage[];
};

export type AgentConversationCreateRequest = typeof classroomio.agent.history.$post;
export type AgentConversationCreateSuccess = Extract<
  InferResponseType<AgentConversationCreateRequest>,
  { success: true }
>;
export type AgentConversationCreateData = AgentConversationCreateSuccess['data'];

export type AgentHistorySaveRequest = (typeof classroomio.agent.history)[':conversationId']['$put'];

export type AgentHistoryRenameRequest = (typeof classroomio.agent.history)[':conversationId']['$patch'];

export type AgentHistoryDeleteRequest = (typeof classroomio.agent.history)[':conversationId']['$delete'];

export type CompactConversationRequest = (typeof classroomio.agent.history)[':conversationId']['compact']['$post'];
export type CompactConversationSuccess = Extract<InferResponseType<CompactConversationRequest>, { success: true }>;

export type GenerateCourseTitleRequest = (typeof classroomio.agent)['generate-course-title']['$post'];
export type GenerateCourseTitleSuccess = Extract<InferResponseType<GenerateCourseTitleRequest>, { success: true }>;
export type GenerateCourseTitleData = GenerateCourseTitleSuccess['data'];
