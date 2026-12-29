import type {
  AddPeopleRequest,
  CourseInvitationItem,
  CourseInvitationSummary,
  CreateStudentInviteRequest,
  DeletePeopleRequest,
  GetStudentInviteAuditRequest,
  GetUserCourseAnalyticsRequest,
  ListCourseInvitationsRequest,
  ListStudentInvitesRequest,
  ListPeopleRequest,
  RemoveCourseInvitationRequest,
  RevokeStudentInviteRequest,
  UpdatePeopleRequest
} from '../utils/types';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';

import type { TAddCourseMembers } from '@cio/utils/validation/course/people';
import { snackbar } from '$features/ui/snackbar/store';

/**
 * API class for course members operations
 */
export class PeopleApi extends BaseApiWithErrors {
  /**
   * People invited to the current course, with whether they joined.
   *
   * Kept on the api object rather than in the page so the invite modal can
   * refresh it right after sending, without the two components having to know
   * about each other.
   */
  invitations = $state<CourseInvitationItem[]>([]);
  invitationSummary = $state<CourseInvitationSummary | null>(null);
  isLoadingInvitations = $state(false);

  /**
   * Lists all course members for a course
   * @param courseId Course ID
   * @returns Array of course members with profile data
   */
  async list(courseId: string) {
    return this.execute<ListPeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'].$get({
          param: { courseId }
        }),
      logContext: 'listing course members',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.list');
        }
      }
    });
  }

  /**
   * Adds course members to a course
   * @param courseId Course ID
   * @param members Array of members to add
   * @returns Array of created members or null on error
   */
  async add(courseId: string, members: TAddCourseMembers) {
    await this.execute<AddPeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'].$post({
          param: { courseId },
          json: members
        }),
      logContext: 'adding course members',
      onSuccess: (response) => {
        if (response.data) {
          const count = Array.isArray(response.data) ? response.data.length : 1;
          snackbar.success(count === 1 ? 'Se agregó 1 persona' : `Se agregaron ${count} personas`);
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.add');
        }
      }
    });
  }

  /**
   * Creates a secure student invite link for a course
   * @param courseId Course ID
   * @param payload Invite settings
   * @returns Invite data including inviteLink
   */
  async createStudentInvite(
    courseId: string,
    payload: {
      preset?: 'ONE_TIME_24H' | 'MULTI_USE_7D' | 'MULTI_USE_30D' | 'CUSTOM';
      expiresAt?: string;
      maxUses?: number;
      allowedEmails?: string[];
      allowedDomains?: string[];
      recipientEmails?: string[];
      recipientCsv?: string;
      sendEmail?: boolean;
      metadata?: Record<string, unknown>;
    }
  ) {
    const result = await this.execute<CreateStudentInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'].$post({
          param: { courseId },
          json: payload
        }),
      logContext: 'creating student invite',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.invite');
          return;
        }
        if ('error' in result && 'field' in result && result.field) {
          this.errors[result.field] = result.error;
        } else if ('error' in result) {
          this.errors.general = result.error;
        }
      }
    });

    return result?.data;
  }

  /**
   * Loads the invitation list for a course into `invitations`.
   * @param courseId Course ID
   */
  async loadInvitations(courseId: string) {
    if (!courseId) return;

    this.isLoadingInvitations = true;

    try {
      const result = await this.execute<ListCourseInvitationsRequest>({
        requestFn: () =>
          classroomio.course[':courseId']['invites']['students'].$get({
            param: { courseId }
          }),
        logContext: 'listing course invitations',
        onSuccess: () => {
          this.success = true;
          this.errors = {};
        },
        onError: (result) => {
          if (typeof result === 'string') {
            snackbar.error('course.navItem.people.invitations.load_failed');
          }
        }
      });

      if (result?.data) {
        this.invitations = result.data.invitations;
        this.invitationSummary = result.data.summary;
      }

      return result?.data;
    } finally {
      this.isLoadingInvitations = false;
    }
  }

  /**
   * Removes a person's finished invitations (revoked, expired or accepted) from this course.
   * @param courseId Course ID
   * @param email Invited email
   */
  async removeInvitation(courseId: string, email: string) {
    return this.execute<RemoveCourseInvitationRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites']['students'].$delete({
          param: { courseId },
          json: { email }
        }),
      logContext: 'removing course invitation',
      onSuccess: () => {
        snackbar.success('audience.invite.remove_snackbar_success');
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error(result);
        }
      }
    });
  }

  /**
   * Lists secure student invites for a course
   * @param courseId Course ID
   */
  async listStudentInvites(courseId: string) {
    const result = await this.execute<ListStudentInvitesRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'].$get({
          param: { courseId }
        }),
      logContext: 'listing student invites',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.invites');
        }
      }
    });

    return result?.data;
  }

  /**
   * Revokes a secure student invite
   * @param courseId Course ID
   * @param inviteId Invite ID
   */
  async revokeStudentInvite(courseId: string, inviteId: string) {
    const result = await this.execute<RevokeStudentInviteRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'][':inviteId']['revoke'].$post({
          param: { courseId, inviteId }
        }),
      logContext: 'revoking student invite',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.revoke');
        }
      }
    });

    return result?.data;
  }

  /**
   * Loads invite audit events for one invite
   * @param courseId Course ID
   * @param inviteId Invite ID
   */
  async getStudentInviteAudit(courseId: string, inviteId: string) {
    const result = await this.execute<GetStudentInviteAuditRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['invites'][':inviteId']['audit'].$get({
          param: { courseId, inviteId }
        }),
      logContext: 'loading invite audit',
      onSuccess: () => {
        this.success = true;
        this.errors = {};
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.audit');
        }
      }
    });

    return result?.data;
  }

  /**
   * Updates a course member
   * @param courseId Course ID
   * @param memberId Member ID
   * @param data Partial member data to update
   * @returns The updated member data or null on error
   */
  async update(courseId: string, memberId: string, data: Partial<{ roleId: number; email: string }>) {
    await this.execute<UpdatePeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':memberId'].$put({
          param: { courseId, memberId },
          json: data
        }),
      logContext: 'updating course member',
      onSuccess: (response) => {
        if (response.data) {
          snackbar.success('snackbar.people.success.updated');
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.update');
          return;
        }
        if ('error' in result && 'field' in result && result.field) {
          this.errors[result.field] = result.error;
          snackbar.error(result.error);
        } else if ('error' in result) {
          this.errors.general = result.error;
          snackbar.error(result.error);
        }
      }
    });
  }

  /**
   * Deletes a course member
   * @param courseId Course ID
   * @param memberId Member ID
   * @returns The deleted member data or null on error
   */
  async delete(courseId: string, memberId: string) {
    await this.execute<DeletePeopleRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':memberId'].$delete({
          param: { courseId, memberId }
        }),
      logContext: 'deleting course member',
      onSuccess: (response) => {
        if (response.data) {
          snackbar.success('snackbar.people.success.removed');
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.remove');
        }
      }
    });
  }

  /**
   * Gets user course analytics for a specific course
   * @param courseId Course ID
   * @param userId User ID (profile ID)
   * @returns User course analytics data or null on error
   */
  async getUserCourseAnalytics(courseId: string, userId: string) {
    return this.execute<GetUserCourseAnalyticsRequest>({
      requestFn: () =>
        classroomio.course[':courseId']['members'][':userId']['analytics'].$get({
          param: { courseId, userId }
        }),
      logContext: 'fetching user course analytics',
      onSuccess: (response) => {
        if (response.data) {
          this.success = true;
          this.errors = {};
        }
      },
      onError: (result) => {
        if (typeof result === 'string') {
          snackbar.error('snackbar.people.error.analytics');
        }
      }
    });
  }
}

export const peopleApi = new PeopleApi();
