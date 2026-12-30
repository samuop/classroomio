<script lang="ts">
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { Button } from '@cio/ui/base/button';
  import { ROLE } from '@cio/utils/constants';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api';
  import { currentOrg } from '$lib/utils/store/org';
  import { peopleApi } from '$features/course/api';
  import { orgApi } from '$features/org/api/org.svelte';
  import { paraElCuadro } from '$features/org/utils/resultado-de-importacion';
  import { DEFAULT_ORG_AUDIENCE_QUERY } from '$features/org/utils/audience-query-utils';
  import { profile } from '$lib/utils/store/user';
  import type { OrgTeamMember } from '$lib/utils/types/org';
  import type { Tutor } from '$features/people/utils/types';
  import { TutorSelectSection, ExistingStudentsSection, BulkEmailSection } from '$features/people/components';
  import CourseUnpublishedNotice from '$features/course/components/course-unpublished-notice.svelte';

  let tutors = $state<Tutor[]>([]);
  let selectedIds = $state<string[]>([]);
  let courseId = $derived(courseApi.course?.id ?? '');
  const addPeopleParm = $derived(new URLSearchParams(page.url.search).get('add'));
  const isOpen = $derived(addPeopleParm === 'true');

  const selectedTutors = $derived(tutors.filter((t) => selectedIds.includes(t.id.toString())));
  const INVITE_MODAL = 'course.navItem.people.invite_modal';

  let isLoadingStudents = $state(false);
  let activeTab = $state<'tutors' | 'students'>('students');
  const enrolledStudentIds = $derived(getEnrolledStudentIds(courseApi.group.people));
  const availableStudents = $derived(
    orgApi.audience.filter(({ profileId }) => profileId && !enrolledStudentIds.has(profileId))
  );
  const enrolledStudents = $derived(
    orgApi.audience.filter(({ profileId }) => profileId && enrolledStudentIds.has(profileId))
  );

  function getTutors(team: OrgTeamMember[]) {
    // `group.tutors` son FILAS DE MIEMBRO, no perfiles: su `id` es el id del
    // groupmember. Comparar ese `id` contra un `profileId` no coincide nunca, y
    // entonces el modal ofrecia a los tutores que el curso YA tenia. Elegir uno
    // reventaba con 500 (choca `unique_group_profile`), asi que la lista pedia
    // justo lo unico que no se podia hacer.
    const existingTutorProfileIds = new Set(
      (courseApi?.group?.tutors ?? []).map((tutor) => tutor.profileId).filter(Boolean)
    );

    return team
      .filter((teamMember) => teamMember.verified)
      .filter((teamMember) => !existingTutorProfileIds.has(teamMember.profileId))
      .map((teamMember) => ({
        id: teamMember.id,
        text: teamMember.fullname,
        profileId: teamMember.profileId,
        email: teamMember.email
      }));
  }

  function getEnrolledStudentIds(courseMembers: typeof courseApi.group.people) {
    return new Set(
      courseMembers
        .filter((member) => Number(member.roleId) === ROLE.STUDENT)
        .map((member) => member.profileId)
        .filter((profileId): profileId is string => Boolean(profileId))
    );
  }

  function setTutors(orgId: string | undefined) {
    if (!orgId) return;
    untrack(async () => {
      await orgApi.getOrgTeam();
      if (orgApi.error) {
        console.error('Error fetching teams', orgApi.error);
        return;
      }
      tutors = getTutors(orgApi.teamMembers);
    });
  }

  function loadStudents(orgId: string | undefined) {
    if (!orgId) return;

    untrack(async () => {
      isLoadingStudents = true;
      try {
        await orgApi.getOrgAudience(orgId, DEFAULT_ORG_AUDIENCE_QUERY, { abortPrevious: true });
      } finally {
        isLoadingStudents = false;
      }
    });
  }

  async function handleStudentSearch(value: string) {
    const orgId = $currentOrg.id;
    if (!orgId) {
      return;
    }

    isLoadingStudents = true;

    try {
      await orgApi.getOrgAudience(
        orgId,
        {
          ...DEFAULT_ORG_AUDIENCE_QUERY,
          search: value.trim() || undefined
        },
        { abortPrevious: true }
      );
    } finally {
      isLoadingStudents = false;
    }
  }

  async function assignExistingStudents(profileIds: string[], sendEmail: boolean) {
    const result = await orgApi.assignAudienceToCourses({
      profileIds,
      courseIds: [courseId],
      sendEmail
    });

    if (!result) {
      return;
    }

    await courseApi.refreshCourse(courseId, $profile.id);
    await peopleApi.loadInvitations(courseId);
  }

  async function inviteNewStudents(recipientCsv: string, sendEmail: boolean) {
    const response = await orgApi.importAudienceMembers({
      recipientCsv,
      courseIds: [courseId],
      sendEmail
    });

    if (!response) {
      return orgApi.importError ?? false;
    }

    await courseApi.refreshCourse(courseId, $profile.id);
    // Brand-new invitees have no profile yet, so refreshCourse alone leaves the
    // screen looking as if nothing happened. This is where they show up.
    await peopleApi.loadInvitations(courseId);

    return orgApi.importResult ? paraElCuadro(orgApi.importResult) : true;
  }

  async function onSubmit() {
    if (!selectedTutors.length) {
      goto(resolve(page.url.pathname, {}));
      return;
    }
    const members = selectedTutors.map((tutor) => ({
      profileId: tutor.profileId,
      roleId: ROLE.TUTOR,
      email: tutor.email,
      name: tutor.text
    }));
    await peopleApi.add(courseId, members);
    if (peopleApi.success) {
      goto(resolve(page.url.pathname, {}));
    }
  }

  function closeModal() {
    goto(resolve(page.url.pathname, {}));
  }

  $effect(() => {
    setTutors($currentOrg.id);
  });

  $effect(() => {
    if (!isOpen || !courseId) return;
    untrack(() => {
      activeTab = 'students';
      void loadStudents($currentOrg.id);
    });
  });
</script>

<Dialog.Root
  open={isOpen}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <Dialog.Content class="max-h-[80vh] w-[96vw] max-w-3xl! overflow-y-auto">
    <Dialog.Header>
      <Dialog.Title>{$t('course.navItem.people.invite_modal.title')}</Dialog.Title>
    </Dialog.Header>

    <CourseUnpublishedNotice />

    <UnderlineTabs.Root bind:value={activeTab}>
      <UnderlineTabs.List class="flex flex-wrap">
        <UnderlineTabs.Trigger value="tutors">
          {$t(`${INVITE_MODAL}.invite`)}
        </UnderlineTabs.Trigger>
        <UnderlineTabs.Trigger value="students">
          {$t(`${INVITE_MODAL}.invite_students`)}
        </UnderlineTabs.Trigger>
      </UnderlineTabs.List>

      <UnderlineTabs.Content value="tutors">
        <div class="space-y-3">
          <TutorSelectSection
            {tutors}
            bind:selectedIds
            isLoading={orgApi.isLoading}
            helperHref={`/org/${$currentOrg.siteName}/settings/teams`}
          />

          <div class="mt-5 flex flex-row-reverse items-center gap-2">
            <Button variant="secondary" type="button" onclick={onSubmit} loading={peopleApi.isLoading}>
              {$t(`${INVITE_MODAL}.finish`)}
            </Button>
          </div>
        </div>
      </UnderlineTabs.Content>

      <UnderlineTabs.Content value="students">
        <div class="space-y-6">
          <ExistingStudentsSection
            students={availableStudents}
            alreadyIn={enrolledStudents}
            isLoading={isLoadingStudents}
            onSearchValueChange={handleStudentSearch}
            onAssign={assignExistingStudents}
          />

          <BulkEmailSection onInvite={inviteNewStudents} />
        </div>
      </UnderlineTabs.Content>
    </UnderlineTabs.Root>
  </Dialog.Content>
</Dialog.Root>
