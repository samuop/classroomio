<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { brandName } from '$lib/utils/branding';
  import { OrgAiTutorSettingsPage } from '$features/ai-tutor-settings';
</script>

<svelte:head>
  <title>{$t('page_titles.ai_tutor')} - {brandName}</title>
</svelte:head>

<OrgAiTutorSettingsPage />
