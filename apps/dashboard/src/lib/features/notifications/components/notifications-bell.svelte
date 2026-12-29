<script lang="ts">
  import { untrack } from 'svelte';
  import BellIcon from '@lucide/svelte/icons/bell';
  import MailWarningIcon from '@lucide/svelte/icons/mail-warning';
  import { Button } from '@cio/ui/base/button';
  import * as Empty from '@cio/ui/base/empty';
  import * as Popover from '@cio/ui/base/popover';

  import { failedEmailsApi } from '../api/failed-emails.svelte';
  import { formatDisplayDateTime } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, isOrgAdmin } from '$lib/utils/store/org';

  /**
   * La campana del encabezado.
   *
   * Era un adorno: decía siempre que no había notificaciones. Hoy cuenta los
   * correos que no llegaron, y sólo a quien administra la empresa; para el resto
   * sigue vacía, que es la verdad.
   */
  let open = $state(false);

  const orgId = $derived($isOrgAdmin ? $currentOrg.id : '');
  const emails = $derived(orgId ? failedEmailsApi.emails : []);

  $effect(() => {
    const id = orgId;
    // Sólo depende de la empresa: lo que `load` lee por dentro no tiene que repetirlo.
    if (id) untrack(() => failedEmailsApi.load(id));
  });

  function handleOpenChange(isOpen: boolean) {
    // Al abrirla se vuelve a preguntar: un correo se da por perdido horas después.
    if (isOpen && orgId) failedEmailsApi.load(orgId);
  }
</script>

<Popover.Root bind:open onOpenChange={handleOpenChange}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        size="icon"
        class="relative"
        aria-label={emails.length > 0
          ? $t('notifications.open_with_count', { count: emails.length })
          : $t('notifications.open')}
      >
        <BellIcon class="custom rounded-full" />
        {#if emails.length > 0}
          <span
            class="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white"
            data-testid="notifications-count"
          >
            {emails.length > 9 ? '9+' : emails.length}
          </span>
        {/if}
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="end" class="w-96! max-w-[calc(100vw-2rem)]! p-0!">
    {#if emails.length === 0}
      <Empty.Root>
        <Empty.Header>
          <Empty.Media variant="icon">
            <BellIcon />
          </Empty.Media>
          <Empty.Title>{$t('common.no_notifications')}</Empty.Title>
          <Empty.Description>{$t('common.no_notifications_hint')}</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <div class="border-b px-4 py-3">
        <p class="text-sm font-semibold">{$t('notifications.failed_emails.title', { count: emails.length })}</p>
        <p class="ui:text-muted-foreground mt-1 text-xs">{$t('notifications.failed_emails.hint')}</p>
      </div>
      <ul class="max-h-96 divide-y overflow-y-auto">
        {#each emails as email (email.id)}
          <li class="flex gap-3 px-4 py-3">
            <MailWarningIcon class="custom mt-0.5 size-4 shrink-0 text-red-600" />
            <div class="min-w-0 flex-1 text-sm">
              <p class="font-medium break-all">{email.para}</p>
              <p class="ui:text-muted-foreground text-xs">
                {email.correo}{email.empresa ? ` · ${email.empresa}` : ''} · {formatDisplayDateTime(email.createdAt)}
              </p>
              <p class="mt-1">{email.motivo}</p>
              {#if email.parecido}
                <p class="mt-1">{$t('notifications.failed_emails.did_you_mean', { email: email.parecido })}</p>
              {/if}
              <button
                type="button"
                class="ui:text-primary mt-2 text-xs font-medium hover:underline"
                onclick={() => failedEmailsApi.dismiss(email.id)}
              >
                {$t('notifications.failed_emails.dismiss')}
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </Popover.Content>
</Popover.Root>
