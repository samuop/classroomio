<script>
  import { t } from '$lib/utils/functions/translations';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { Empty } from '@cio/ui/custom/empty';
</script>

<div class="flex h-screen w-screen flex-col items-center justify-center">
  <Empty
    title={$t('error_pages.restricted.title')}
    description={$t('error_pages.restricted.description')}
    icon={LockIcon}
    variant="page"
    layout="full-page"
    showLogo={true}
  />
</div>
