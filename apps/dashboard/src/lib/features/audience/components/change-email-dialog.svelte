<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { InputField } from '@cio/ui/custom/input-field';
  import { t } from '$lib/utils/functions/translations';
  import { emailChangeApi } from '$features/audience/api/email-change.svelte';
  import type { OrganizationAudienceMember } from '$features/org/utils/types';

  /**
   * Para el alumno que perdió su casilla. No cambia nada acá: manda la
   * confirmación al correo NUEVO, y queda a la vista a dónde se mandó.
   */
  interface Props {
    open: boolean;
    member: OrganizationAudienceMember | null;
    /** La lista cambia si se anuló una invitación pendiente a ese correo. */
    onRequested?: () => void | Promise<void>;
  }

  let { open = $bindable(false), member, onRequested }: Props = $props();

  let email = $state('');
  let sentTo = $state('');
  let revokedInvite = $state(false);

  // Cada vez que se abre, de cero: lo del alumno anterior no puede quedar escrito.
  $effect(() => {
    if (!open) return;
    email = '';
    sentTo = '';
    revokedInvite = false;
    emailChangeApi.message = '';
  });

  async function pedir(event: SubmitEvent) {
    event.preventDefault();
    if (!member) return;

    const pedido = await emailChangeApi.request(Number(member.id), email.trim());
    if (!pedido) return;

    sentTo = pedido.to;
    revokedInvite = pedido.revokedInvites > 0;
    if (revokedInvite) await onRequested?.();
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="w-full max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('audience.change_email.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('audience.change_email.description', { name: member?.name || member?.email || '' })}
      </Dialog.Description>
    </Dialog.Header>

    {#if sentTo}
      <div class="space-y-4">
        <p class="text-sm">{$t('audience.change_email.sent', { email: sentTo })}</p>
        {#if revokedInvite}
          <p class="text-sm">{$t('audience.change_email.revoked_invite')}</p>
        {/if}
        <div class="flex justify-end">
          <Button onclick={() => (open = false)}>{$t('audience.change_email.done')}</Button>
        </div>
      </div>
    {:else}
      <form class="space-y-4" onsubmit={pedir}>
        <p class="ui:text-muted-foreground text-sm break-words">
          {$t('audience.change_email.current', { email: member?.email ?? '' })}
        </p>
        <InputField
          label={$t('audience.change_email.new_email')}
          type="email"
          bind:value={email}
          isRequired
          errorMessage={emailChangeApi.message}
        />
        <div class="flex justify-end gap-2">
          <Button type="button" variant="outline" onclick={() => (open = false)} disabled={emailChangeApi.isLoading}>
            {$t('audience.change_email.cancel')}
          </Button>
          <Button type="submit" loading={emailChangeApi.isLoading} disabled={!email.trim() || emailChangeApi.isLoading}>
            {$t('audience.change_email.submit')}
          </Button>
        </div>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
