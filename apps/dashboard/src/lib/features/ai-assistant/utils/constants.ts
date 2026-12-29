/** When set (e.g. to `1`), the streaming "don't reload" banner stays hidden across sessions */
export const AI_AGENT_RUNNING_WARNING_DISMISSED_KEY = 'classroomio-ai-agent-running-warning-dismissed';

export const AI_COURSE_CHAT_DEFAULT_WIDTH = 560;
export const AI_COURSE_CHAT_MIN_WIDTH = 320;
export const AI_COURSE_CHAT_MAX_WIDTH = 1100;
export const AI_COURSE_CHAT_STORAGE_KEY = 'classroomio-ai-course-chat-width';

/**
 * Los atajos del chat vacío. Lo que se manda es lo que el botón DICE.
 *
 * Mandaban un pedido aparte, en inglés: el botón decía «Redactar una lección», al
 * modelo le llegaba «Draft a lesson», y la docente recibía la lección en inglés y
 * tenía que gastar otra ronda en pedirla en español (producción, 2026-12-18).
 */
export const AI_ASSISTANT_QUICK_ACTIONS = [
  'ai_assistant.quick_action.upload_document_course',
  'ai_assistant.quick_action.draft_lesson',
  'ai_assistant.quick_action.generate_questions_from_lesson',
  'ai_assistant.quick_action.summarize_lesson',
  'ai_assistant.quick_action.publish_course'
] as const;

/** Los del alumno. Igual que los de arriba: se manda lo que dice el botón. */
export const STUDENT_QUICK_ACTIONS = [
  'ai_assistant.student_quick_action.explain_lesson',
  'ai_assistant.student_quick_action.quiz_me',
  'ai_assistant.student_quick_action.summarize_section',
  'ai_assistant.student_quick_action.what_to_review'
] as const;
