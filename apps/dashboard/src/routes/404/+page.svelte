<script>
  import { t } from '$lib/utils/functions/translations';
  import { page } from '$app/state';
  import { Button } from '@cio/ui/base/button';
  import SearchXIcon from '@lucide/svelte/icons/search-x';
  import { Empty } from '@cio/ui/custom/empty';

  let query = $derived(new URLSearchParams(page.url.search));
  let isOrg = $derived(query.get('type') === 'org');

  function handleClick() {
    window.location.href = '/';
  }
</script>

<Empty
  title={isOrg ? $t('error_pages.not_found.org') : $t('error_pages.not_found.title')}
  description={$t('error_pages.not_found.description')}
  icon={SearchXIcon}
  variant="page"
  layout="full-page"
  showLogo={true}
>
  <Button onclick={handleClick}>{$t('error_pages.go_home')}</Button>
</Empty>
