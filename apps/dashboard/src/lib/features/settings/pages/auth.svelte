<script lang="ts">
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { UpgradeBanner } from '$features/ui';

  import AuthGeneral from '../components/auth-general.svelte';
  import AuthTokenAuth from '../components/auth-token-auth.svelte';

  // Determine current tab from URL
  function getTabFromPath(path: string): string {
    if (path.endsWith('/auth/token-auth')) return 'token-auth';

    return 'general';
  }

  // State for current tab - sync with URL
  let currentTab = $derived(getTabFromPath($page.url.pathname));

  function handleTabChange(value: string) {
    if (value === currentTab) return;

    const basePath = $currentOrgPath + '/settings/auth';

    switch (value) {
      case 'general':
        goto(basePath);
        break;
      case 'token-auth':
        goto(basePath + '/token-auth');
        break;
    }
  }
</script>

<UpgradeBanner>{$t('upgrade.enterprise_required')}</UpgradeBanner>

<UnderlineTabs.Root value={currentTab} onValueChange={(e) => handleTabChange(e)}>
  <UnderlineTabs.List class="mb-6">
    <UnderlineTabs.Trigger value="general">
      {$t('settings.auth.tabs.general')}
    </UnderlineTabs.Trigger>
    <UnderlineTabs.Trigger value="token-auth">
      {$t('settings.auth.tabs.token_auth')}
    </UnderlineTabs.Trigger>
  </UnderlineTabs.List>

  <UnderlineTabs.Content value="general">
    <AuthGeneral />
  </UnderlineTabs.Content>

  <UnderlineTabs.Content value="token-auth">
    <AuthTokenAuth />
  </UnderlineTabs.Content>
</UnderlineTabs.Root>
