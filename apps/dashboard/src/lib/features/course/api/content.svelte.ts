import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { mensajeEnEspanol } from '$lib/utils/services/api/mensaje-en-espanol';
import { snackbar } from '$features/ui/snackbar/store';
import type { DeleteCourseContentRequest, UpdateCourseContentRequest } from '../utils/types';
import { ContentType } from '@cio/utils/constants/content';

export class ContentApi extends BaseApiWithErrors {
  async updateContent(
    courseId: string,
    items: Array<{
      id: string;
      type: ContentType.Lesson | ContentType.Exercise;
      isUnlocked?: boolean;
      order?: number;
      sectionId?: string | null;
    }>
  ) {
    const result = await this.execute<UpdateCourseContentRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].content.$put({
          param: { courseId },
          json: { items }
        }),
      logContext: 'updating course content',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (error) => {
        const errorMessage = typeof error === 'string' ? error : (error as any)?.error;
        snackbar.error(mensajeEnEspanol(errorMessage));
      }
    });

    return Boolean(result?.success);
  }

  /** Unlock (isUnlocked=true) or lock every lesson and exercise in the course at once. */
  async setLockAll(courseId: string, isUnlocked: boolean) {
    const result = await this.execute({
      requestFn: () =>
        classroomio.course[':courseId'].content['lock-all'].$put({
          param: { courseId },
          json: { isUnlocked }
        }),
      logContext: 'updating course content lock state',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (error) => {
        const errorMessage = typeof error === 'string' ? error : (error as any)?.error;
        snackbar.error(mensajeEnEspanol(errorMessage));
      }
    });

    return Boolean(result?.success);
  }

  async deleteContent(
    courseId: string,
    payload: { sectionId?: string; items?: Array<{ id: string; type: ContentType.Lesson | ContentType.Exercise }> }
  ) {
    const result = await this.execute<DeleteCourseContentRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].content.$delete({
          param: { courseId },
          json: payload
        }),
      logContext: 'deleting course content',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (error) => {
        const errorMessage = typeof error === 'string' ? error : (error as any)?.error;
        snackbar.error(mensajeEnEspanol(errorMessage));
      }
    });

    return Boolean(result?.success);
  }
}

export const contentApi = new ContentApi();
