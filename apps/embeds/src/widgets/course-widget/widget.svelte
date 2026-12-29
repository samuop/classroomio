<script lang="ts">
  import { onMount } from 'svelte';
  import type { TWidgetPayload } from '@cio/utils/validation/widget';
  import { CourseWidget } from '@cio/ui/custom/widget-layouts';

  // El código que se pega en el sitio siempre trae la dirección de la API.
  let { publicKey, apiBaseUrl }: { publicKey: string; apiBaseUrl?: string } = $props();

  let payload = $state<TWidgetPayload | null>(null);
  let errorMessage = $state('');

  async function loadPayload() {
    try {
      errorMessage = '';

      if (!apiBaseUrl) {
        throw new Error('Missing data-api-base-url');
      }

      const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/widgets/${publicKey}/payload`);
      const result = (await response.json()) as { success?: boolean; data?: TWidgetPayload; error?: string };

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error || 'Failed to load widget');
      }

      payload = result.data;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Failed to load widget';
    }
  }

  onMount(() => {
    void loadPayload();
  });
</script>

{#if errorMessage}
  <div class="cio-widget-shell cio-widget-error">
    <p>{errorMessage}</p>
  </div>
{:else if !payload}
  <div class="cio-widget-shell cio-widget-loading">
    <div class="cio-widget-spinner" aria-hidden="true"></div>
  </div>
{:else}
  <CourseWidget {payload} />
{/if}
