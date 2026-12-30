<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Card from '@cio/ui/base/card';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import AuthUI from '$features/ui/auth-ui.svelte';
  import { emailChangeApi, type EmailChangePreview } from '$features/audience/api/email-change.svelte';
  import { brandName } from '$lib/utils/branding';
  import { t } from '$lib/utils/functions/translations';

  /**
   * La persona confirma, desde el enlace que llegó a su correo nuevo, que su
   * cuenta pasa a usarlo. Confirma apretando el botón y no al abrir la página:
   * los filtros de correo abren los enlaces solos.
   */
  let token = $state('');
  let change = $state<EmailChangePreview | null>(null);
  let confirmedEmail = $state('');
  let isReading = $state(true);

  onMount(async () => {
    // Después del `#` no viaja al servidor: ver `services/organization/email-change.ts`.
    token = window.location.hash.slice(1);
    change = (await emailChangeApi.preview(token)) ?? null;
    isReading = false;
  });

  async function confirmar() {
    const hecho = await emailChangeApi.confirm(token);
    if (hecho) confirmedEmail = hecho.email;
  }
</script>

<svelte:head>
  <title>{$t('page_titles.change_email')} - {brandName}</title>
</svelte:head>

<AuthUI handleSubmit={confirmar} showOnlyContent={true} showLogo={true}>
  {#if isReading}
    <div class="ui:flex ui:justify-center ui:py-6"><Spinner class="ui:size-5" /></div>
  {:else if confirmedEmail}
    <div class="ui:flex ui:flex-col ui:gap-6">
      <div>
        <Card.Title class="ui:text-xl">{$t('change_email.done_title')}</Card.Title>
        <Card.Description class="ui:mt-2 break-words">
          {$t('change_email.done', { email: confirmedEmail })}
        </Card.Description>
      </div>
      <div class="ui:flex ui:w-full ui:flex-col ui:gap-2">
        <Button type="button" class="ui:w-full" onclick={() => goto(resolve('/login', {}))}>
          {$t('change_email.log_in')}
        </Button>
        <Button type="button" variant="ghost" class="ui:w-full" onclick={() => goto(resolve('/forgot', {}))}>
          {$t('change_email.forgot_password')}
        </Button>
      </div>
    </div>
  {:else if change}
    <div class="ui:flex ui:flex-col ui:gap-6">
      <div>
        <Card.Title class="ui:text-xl">{$t('change_email.title')}</Card.Title>
        <Card.Description class="ui:mt-2 break-words">
          {$t('change_email.description', {
            organization: change.organizationName,
            current: change.currentEmail,
            email: change.newEmail
          })}
        </Card.Description>
      </div>
      {#if emailChangeApi.message}
        <p class="ui:text-destructive ui:text-sm" role="alert">{emailChangeApi.message}</p>
      {/if}
      <Button type="submit" class="ui:w-full" loading={emailChangeApi.isLoading} disabled={emailChangeApi.isLoading}>
        {$t('change_email.confirm')}
      </Button>
    </div>
  {:else}
    <div class="ui:flex ui:flex-col ui:gap-6">
      <div>
        <Card.Title class="ui:text-xl">{$t('change_email.invalid_title')}</Card.Title>
        <Card.Description class="ui:mt-2">{emailChangeApi.message}</Card.Description>
      </div>
      <Button type="button" class="ui:w-full" onclick={() => goto(resolve('/login', {}))}>
        {$t('change_email.log_in')}
      </Button>
    </div>
  {/if}
</AuthUI>
