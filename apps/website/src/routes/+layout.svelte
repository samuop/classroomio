<script>
  import { page } from '$app/state';
  import { Footer, Navigation, NotFound } from '$lib/components';
  import extend from 'just-extend';
  import { MetaTags } from 'svelte-meta-tags';

  import '../app.css';

  let { children, data } = $props();

  let metaTags = $derived(extend(true, {}, data.baseMetaTags, page.data.pageMetaTags));
</script>

<MetaTags {...metaTags} />

<div class="overflow-hidden bg-white">
  <Navigation stars={data.stars} />

  {#if page.status === 404}
    <NotFound className="mt-5" />
  {:else}
    {@render children?.()}
  {/if}

  <Footer />
</div>
