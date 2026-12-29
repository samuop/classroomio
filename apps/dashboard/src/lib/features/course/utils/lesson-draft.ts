import { IDIOMA } from '@cio/utils/constants';

interface LessonDraft {
  content: string;
  timestamp: number;
}

/** Con el idioma en la clave porque así están los borradores que ya hay en los navegadores. */
function draftKey(lessonId: string): string {
  return `lesson-draft-${lessonId}-${IDIOMA}`;
}

export function saveDraft(lessonId: string, content: string) {
  try {
    const draft: LessonDraft = { content, timestamp: Date.now() };
    localStorage.setItem(draftKey(lessonId), JSON.stringify(draft));
  } catch {
    // localStorage may be full or unavailable
  }
}

export function loadDraft(lessonId: string): LessonDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(lessonId));
    if (!raw) return null;
    return JSON.parse(raw) as LessonDraft;
  } catch {
    return null;
  }
}

export function clearDraft(lessonId: string) {
  try {
    localStorage.removeItem(draftKey(lessonId));
  } catch {
    // ignore
  }
}
