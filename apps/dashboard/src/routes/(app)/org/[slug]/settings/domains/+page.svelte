<script>
  import { brandName } from '$lib/utils/branding';
  import { DomainsPage } from '$features/settings/pages';
  import { t } from '$lib/utils/functions/translations';
  import * as Page from '@cio/ui/base/page';
</script>

<svelte:head>
  <title>{$t('page_titles.domains')} - {brandName}</title>
</svelte:head>

<Page.Header>
  <Page.HeaderContent>
    <Page.Title>{$t('components.settings.domains.title')}</Page.Title>
    <Page.Subtitle>{$t('components.settings.domains.page_subtitle')}</Page.Subtitle>
  </Page.HeaderContent>
</Page.Header>
<Page.Body>
  {#snippet child()}
    <DomainsPage />
  {/snippet}
</Page.Body>
