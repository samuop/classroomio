<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { brandName } from '$lib/utils/branding';
  import { page } from '$app/state';
  import AuthUI from '$features/ui/auth-ui.svelte';
  import { Button } from '@cio/ui/base/button';
  import * as Card from '@cio/ui/base/card';
  import { currentOrgBrand } from '$lib/utils/store/org';
  import * as Avatar from '@cio/ui/base/avatar';
  import { shortenName } from '$lib/utils/functions/string';

  const errorCode = $derived(new URLSearchParams(page.url.search).get('error'));

  function goHome() {
    window.location.href = '/';
  }
</script>

<svelte:head>
  <title>{$t('page_titles.auth_failed')} - {brandName}</title>
</svelte:head>

<AuthUI isLogin={false} showOnlyContent={true}>
  <div class="flex flex-col items-center gap-4">
    <Avatar.Root>
      <Avatar.Image src={$currentOrgBrand.avatarUrl} alt={$currentOrgBrand.name ? $currentOrgBrand.name : brandName} />
      <Avatar.Fallback>{shortenName($currentOrgBrand.name || brandName)}</Avatar.Fallback>
    </Avatar.Root>

    <p class="text-xl font-semibold">{$t('error_pages.unexpected.title')}</p>

    {#if errorCode}
      <Card.Description class="border px-2 py-1">
        {$t('error_pages.auth.code')}
        {errorCode}
      </Card.Description>
    {/if}

    <Card.Description class="text-center">
      {$t('error_pages.auth.description')}
    </Card.Description>

    <Button onclick={goHome} class="">{$t('error_pages.go_home')}</Button>
  </div>
</AuthUI>
