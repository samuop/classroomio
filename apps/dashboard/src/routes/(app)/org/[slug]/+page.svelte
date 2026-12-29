<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { brandName } from '$lib/utils/branding';
  import CourseCreatorWizard from '$features/ai-assistant/components/course-creator-wizard.svelte';
</script>

<svelte:head>
  <title>{$t('page_titles.home')} - {brandName}</title>
</svelte:head>

<CourseCreatorWizard />
