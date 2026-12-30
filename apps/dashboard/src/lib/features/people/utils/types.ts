import type { OrganizationAudience, OrganizationTeamMembers } from '$features/org/utils/types';

type OrgTeamMemberItem = OrganizationTeamMembers[number];
export type Tutor = Pick<OrgTeamMemberItem, 'id' | 'profileId' | 'email'> & {
  text: OrgTeamMemberItem['fullname'];
};

type OrgAudienceMemberItem = OrganizationAudience[number];
export type OrgStudent = OrgAudienceMemberItem;

/** Quienes ya tenían cuenta y acceso cuando se los quiso invitar, y por dónde entran. */
export interface AlreadyStudents {
  emails: string[];
  accessUrl: string;
}

/**
 * Lo que el cuadro de invitar hace después de mandar la lista. `true`, salió bien
 * (se vacía); un texto, el error a mostrar debajo; `false`, falló sin texto
 * propio; el objeto, salió para algunos: en la lista quedan sólo los que se
 * dejaron afuera, con el motivo, y se avisa quiénes ya tenían acceso.
 */
export type InviteOutcome = boolean | string | { remaining: string; message: string; already?: AlreadyStudents | null };
