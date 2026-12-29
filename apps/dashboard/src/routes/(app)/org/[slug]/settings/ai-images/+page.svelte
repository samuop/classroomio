<script lang="ts">
  import { brandName } from '$lib/utils/branding';
  import { t } from '$lib/utils/functions/translations';
  import { OrgAiImageSettingsPage } from '$features/ai-image-settings';
</script>

<svelte:head>
  <title>{$t('settings.tabs.ai_images_tab')} - {brandName}</title>
</svelte:head>

<OrgAiImageSettingsPage />
