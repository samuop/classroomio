<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount, untrack } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import AuthUI from '$features/ui/auth-ui.svelte';
  import { currentOrg, mergeAccountOrgFromServer, orgBrand } from '$lib/utils/store/org';
  import { setTheme } from '$lib/utils/functions/theme';
  import { classroomio } from '$lib/utils/services/api';
  import { profile } from '$lib/utils/store/user';
  import { mensajeEnEspanol } from '$lib/utils/services/api/mensaje-en-espanol';
  import { snackbar } from '$features/ui/snackbar/store';
  import { page } from '$app/state';
  import { t } from '$lib/utils/functions/translations';
  import { logout } from '$lib/utils/functions/logout';
  import { ROLE } from '@cio/utils/constants';

  let { data } = $props();

  let loading = $state(false);

  const inviteStatus = $derived(data.invite?.invite?.status ?? 'INVALID');
  const isInviteEmailMismatch = $derived(
    Boolean(
      $profile.email &&
        data.invite?.invite?.email &&
        $profile.email.toLowerCase() !== data.invite.invite.email.toLowerCase()
    )
  );
  const canJoinOrganization = $derived(inviteStatus === 'ACTIVE' && !isInviteEmailMismatch);
  const isAlreadyJoined = $derived(inviteStatus === 'ACCEPTED');

  const orgSlug = $derived(data.currentOrg?.siteName ?? data.invite.organization.siteName ?? '');

  function buildInviteAuthParams(pathname: string, email: string): string {
    const parts: string[] = [];
    if (pathname) parts.push(`redirect=${encodeURIComponent(pathname)}`);
    if (email) parts.push(`email=${encodeURIComponent(email)}`);
    return parts.join('&');
  }

  /**
   * Volver de crear la cuenta (o de iniciar sesión) desde esta invitación ES
   * aceptarla.
   *
   * Se volvía a esta página y había que apretar «Aceptar» OTRA vez: quien cerraba
   * la pestaña en ese momento quedaba con una cuenta sin empresa, y con el
   * registro sólo por invitación nada lo volvía a meter en la suya. El registro y
   * el inicio de sesión vuelven con esta marca, y la página acepta sola. Es lo
   * mismo que el botón: el servidor sigue exigiendo que el correo sea el invitado.
   */
  const MARCA_DE_ACEPTAR = 'aceptar';

  function caminoDeVuelta(): string {
    const pathname = page.url?.pathname || '';
    return pathname ? `${pathname}?${MARCA_DE_ACEPTAR}=1` : '';
  }

  const loginParams = $derived(buildInviteAuthParams(caminoDeVuelta(), data.invite?.invite?.email || ''));

  // Con la marca con que se presenta la empresa (ver `orgBrand`).
  const orgName = $derived(orgBrand(data.invite?.organization).name);
  const inviteRoleId = $derived(data.invite?.invite?.roleId ?? 0);

  function getBlockedInviteMessage(): string {
    if (isInviteEmailMismatch) {
      return t.get('invite.organization.messages.email_mismatch');
    }

    if (inviteStatus === 'EXPIRED') {
      return t.get('invite.organization.messages.expired');
    }

    if (inviteStatus === 'REVOKED') {
      return t.get('invite.organization.messages.revoked');
    }

    if (inviteStatus === 'ACCEPTED') {
      return t.get('invite.organization.messages.accepted');
    }

    return t.get('invite.organization.messages.invalid');
  }

  async function handleSubmit() {
    if (inviteStatus !== 'ACTIVE') {
      snackbar.error(getBlockedInviteMessage());
      return;
    }

    if (!$profile.id || !$profile.email) {
      const qs = buildInviteAuthParams(caminoDeVuelta(), data.invite?.invite?.email || '');
      return goto(resolve(`/signup?${qs}`, {}));
    }

    if (isInviteEmailMismatch) {
      snackbar.error(getBlockedInviteMessage());
      return;
    }

    loading = true;

    try {
      const response = await classroomio.invite.organization[':token'].accept.$post({
        param: { token: data.token }
      });
      const result = await response.json();

      if (!result.success || !result.data) {
        const failed = result as { error?: string; message?: string; code?: string };
        snackbar.error(
          failed.error || failed.message
            ? mensajeEnEspanol(failed.error ?? failed.message, failed.code)
            : t.get('invite.organization.messages.join_failed')
        );
        return;
      }

      snackbar.success('invite.organization.messages.joined');

      window.location.href = result.data.redirectTo || '/org';
    } catch (error) {
      console.error('Failed to accept organization invite', error);
      snackbar.error('invite.organization.messages.join_failed');
    } finally {
      loading = false;
    }
  }

  /**
   * Signing in as someone else is the normal case for whoever forwarded the
   * invite — an admin testing it, or a shared machine. Refusing to accept is
   * right; leaving them on a dead screen was not. The accept button was
   * disabled, and the only other link went to a login form with the invitee's
   * address locked in, which is useless when that person has no account yet.
   *
   * Dropping the session and reloading puts the page back in its anonymous
   * state, where "Aceptar invitación" leads to signup as it should.
   */
  async function switchAccount() {
    loading = true;

    try {
      await logout(false);
      window.location.reload();
    } catch (error) {
      console.error('Failed to sign out before accepting invite', error);
      loading = false;
    }
  }

  function handleNavigateAfterJoined() {
    if (inviteRoleId === ROLE.STUDENT) {
      return goto(resolve('/lms', {}));
    }
    return goto(resolve(orgSlug ? `/org/${orgSlug}` : '/org', {}));
  }

  /**
   * Quien ya aceptó y ya entró no tiene nada que hacer acá.
   *
   * Hay quien usa el correo de la invitación como puerta de entrada. Le aparecía
   * «¿Ya tenés una cuenta? Iniciar sesión» también después de iniciarla, y
   * volvía a poner la contraseña (producción, 2026-12-28: dos ingresos seguidos).
   */
  let yaEnviadoASuLugar = false;

  $effect(() => {
    if (yaEnviadoASuLugar || !isAlreadyJoined || !$profile.id || isInviteEmailMismatch) return;

    yaEnviadoASuLugar = true;
    untrack(() => handleNavigateAfterJoined());
  });

  let aceptacionAutomaticaIntentada = false;

  $effect(() => {
    if (aceptacionAutomaticaIntentada) return;
    if (page.url?.searchParams.get(MARCA_DE_ACEPTAR) !== '1') return;
    // La sesión llega después de montar: se espera al perfil, y una invitación
    // de otro correo (o vencida) no se intenta — su cartel ya explica por qué.
    if (!$profile.id || !canJoinOrganization) return;

    aceptacionAutomaticaIntentada = true;
    untrack(() => handleSubmit());
  });

  onMount(async () => {
    if (!data.currentOrg) return;

    setTheme(orgBrand(data.currentOrg).theme);
    currentOrg.set(mergeAccountOrgFromServer(data.currentOrg));
  });
</script>

<svelte:head>
  <title>{$t('invite.organization.page_title', { orgName })}</title>
</svelte:head>

<AuthUI isLogin={false} {handleSubmit} isLoading={loading} showOnlyContent={true} showLogo={true}>
  <div class="mt-0 w-full">
    <p class="text-center text-sm font-light dark:text-white">
      {#if inviteRoleId === ROLE.STUDENT}
        {$t('invite.organization.invitation_student', { orgName })}
      {:else if inviteRoleId === ROLE.TUTOR}
        {$t('invite.organization.invitation_teacher', { orgName })}
      {:else if inviteRoleId === ROLE.ADMIN}
        {$t('invite.organization.invitation_admin', { orgName })}
      {:else}
        {$t('invite.organization.invitation_fallback', {
          orgName,
          role: data.invite.invite.roleLabel
        })}
      {/if}
    </p>
    <p class="mt-3 text-center text-sm font-light dark:text-white">
      {$t('invite.organization.email_line', { email: data.invite.invite.email })}
    </p>

    {#if isInviteEmailMismatch}
      <p class="mt-3 text-center text-sm text-red-500">
        {$t('invite.organization.session_mismatch', {
          current: $profile.email,
          invited: data.invite?.invite?.email ?? ''
        })}
      </p>
    {:else if !canJoinOrganization && !isAlreadyJoined}
      <p class="mt-3 text-center text-sm text-red-500">{getBlockedInviteMessage()}</p>
    {/if}
  </div>

  <div class="my-4 flex w-full flex-col items-center justify-center gap-3">
    {#if isInviteEmailMismatch}
      <Button type="button" onclick={switchAccount} disabled={loading} {loading}>
        {$t('invite.organization.switch_account')}
      </Button>
    {:else if isAlreadyJoined}
      <Button type="button" onclick={handleNavigateAfterJoined}>
        {#if inviteRoleId === ROLE.STUDENT}
          {$t('navigation.goto_lms')}
        {:else}
          {$t('invite.organization.go_to_dashboard')}
        {/if}
      </Button>
    {:else}
      <Button type="submit" disabled={!canJoinOrganization || loading} {loading}>
        {$t('invite.organization.accept_button')}
      </Button>
    {/if}
    {#if !$profile.id}
      <p class="ui:text-muted-foreground text-center text-sm">
        {$t('login.already_have_account')}
        <a class="ui:text-primary hover:underline" href={resolve(`/login?${loginParams}`, {})}> {$t('login.login')}</a>
      </p>
    {/if}
  </div>
</AuthUI>
