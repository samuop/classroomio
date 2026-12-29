import type { classroomio, InferResponseType } from '$lib/utils/services/api';

export type ListFailedEmailsRequest = (typeof classroomio.organization)['failed-emails']['$get'];
export type ListFailedEmailsSuccess = Extract<InferResponseType<ListFailedEmailsRequest>, { success: true }>;
export type FailedEmail = ListFailedEmailsSuccess['data'][number];

export type DismissFailedEmailRequest = (typeof classroomio.organization)['failed-emails'][':id']['dismiss']['$post'];
