<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { brandName } from '$lib/utils/branding';
  import { CommunityQuestionPage } from '$features/community/pages';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';

  let { data } = $props();

  const communityPath = $derived(page.url.pathname.replace(/\/[^/]+$/, ''));
</script>

<svelte:head>
  <title>{$t('page_titles.community_question')} - {brandName}</title>
</svelte:head>

<CommunityQuestionPage slug={data.slug} question={data.question} backHref={resolve(communityPath, {})} />
