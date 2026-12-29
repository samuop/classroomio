<script>
  import { brandName } from '$lib/utils/branding';
  import { AiCreditsPage } from '$features/settings/pages';
  import { t } from '$lib/utils/functions/translations';
  import * as Page from '@cio/ui/base/page';
</script>

<svelte:head>
  <title>{$t('page_titles.ai_credits')} - {brandName}</title>
</svelte:head>

<Page.Header>
  <Page.HeaderContent>
    <Page.Title>{$t('settings.ai_credits.sub_title')}</Page.Title>
    <Page.Subtitle>{$t('settings.ai_credits.page_subtitle')}</Page.Subtitle>
  </Page.HeaderContent>
</Page.Header>
<Page.Body>
  {#snippet child()}
    <AiCreditsPage />
  {/snippet}
</Page.Body>
