<script lang="ts">
  import { brandName } from '$lib/utils/branding';
  import AuthUI from '$features/ui/auth-ui.svelte';
  import { LOGIN_FIELDS } from '$lib/utils/constants/authentication';
  import { t } from '$lib/utils/functions/translations';
  import { authValidation } from '$lib/utils/functions/validator';
  import { currentOrg, currentOrgBrand } from '$lib/utils/store/org';
  import { authClient } from '$lib/utils/services/auth/client';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { globalStore } from '$lib/utils/store/app';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { Password } from '@cio/ui/custom/password';
  import { Button } from '@cio/ui/base/button';
  import { mensajeEnEspanol } from '$lib/utils/services/api/mensaje-en-espanol';
  import { rrhhEntryNotice } from '$features/auth/utils/rrhh-entry';

  const emailFromUrl = page.url.searchParams.get('email') ?? '';
  const isEmailPrefilled = !!emailFromUrl;

  // Why the sign-in from the HR platform ended here instead of inside (see rrhh-entry.ts)
  const rrhhEntryNoticeKey = rrhhEntryNotice(page.url.searchParams.get('entrada'));

  let fields = $state(Object.assign({}, LOGIN_FIELDS, emailFromUrl ? { email: emailFromUrl } : {}));

  let submitError: string | undefined = $state();
  let loading = $state(false);
  let errors = $state(Object.assign({}, LOGIN_FIELDS));

  const redirectUrl = $derived(page.url.searchParams.get('redirect'));

  const hideGoogleAuth = $derived(!!($globalStore.isOrgSite && $currentOrg.disableGoogleAuth));

  async function handleSubmit() {
    if ($globalStore.isOrgSite && $currentOrg.disableEmailPassword) {
      submitError = t.get('settings.auth.login.email_password_disabled');
      return;
    }

    const validationRes = authValidation(fields);
    console.log('validationRes', validationRes);

    if (Object.keys(validationRes).length) {
      errors = Object.assign(errors, validationRes);
      return;
    }

    try {
      loading = true;

      const { data, error } = await authClient.signIn.email(
        {
          email: fields.email,
          password: fields.password
        },
        {
          onSuccess: () => {
            const redirect = redirectUrl || '/';
            window.location.href = redirect.startsWith('/') ? redirect : `/?redirect=${encodeURIComponent(redirect)}`;
          }
        }
      );

      console.log('data', data);

      if (error) throw error;
    } catch (error) {
      const err = error as { code?: string; error_description?: string; message?: string };
      submitError = mensajeEnEspanol(err?.error_description ?? err?.message, err?.code);
      loading = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('page_titles.login')} - {$currentOrgBrand.name || brandName}</title>
</svelte:head>

<AuthUI isLogin={true} {handleSubmit} isLoading={loading} {hideGoogleAuth}>
  <div class="ui:flex ui:flex-col ui:gap-6">
    {#if rrhhEntryNoticeKey}
      <!-- The dashboard's own classes, not `ui:`: the precompiled `ui:` set has no amber text color (white on amber) -->
      <div
        role="status"
        data-testid="rrhh-entry-notice"
        class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <p class="text-sm">{$t(rrhhEntryNoticeKey)}</p>
      </div>
    {/if}

    <Field.Field>
      <Field.Label for="email">{$t('login.email')}</Field.Label>
      <Field.Content>
        <Input
          id="email"
          type="email"
          bind:value={fields.email}
          oninput={() => (errors.email = '')}
          placeholder="you@domain.com"
          disabled={loading || isEmailPrefilled}
          readonly={isEmailPrefilled}
          autofocus
          aria-invalid={errors.email ? 'true' : undefined}
          autocomplete="username"
        />
        {#if errors.email}
          <Field.Error>{$t(errors.email)}</Field.Error>
        {/if}
      </Field.Content>
    </Field.Field>

    <!-- Password Section (when email/password not disabled) -->
    {#if !($globalStore.isOrgSite && $currentOrg.disableEmailPassword)}
      <Field.Field>
        <div class="ui:flex ui:items-center ui:justify-between">
          <Field.Label for="password">{$t('login.password')}</Field.Label>
          <a class="ui:text-sm ui:text-primary ui:hover:underline" href={resolve('/forgot', {})}>
            {$t('login.forgot')}
          </a>
        </div>
        <Field.Content>
          <Password
            id="password"
            bind:value={fields.password}
            placeholder="************"
            disabled={loading}
            aria-invalid={errors.password ? 'true' : undefined}
            autocomplete="current-password"
          />
          {#if errors.password}
            <Field.Error>{$t(errors.password)}</Field.Error>
          {/if}
        </Field.Content>
      </Field.Field>

      {#if submitError}
        <p class="ui:text-sm ui:text-destructive">{submitError}</p>
      {/if}

      <Button type="submit" disabled={loading} {loading} class="ui:w-full">
        {$t('login.login')}
      </Button>
    {:else}
      <div
        class="ui:p-4 ui:bg-amber-50 ui:dark:bg-amber-900/20 ui:rounded-lg ui:border ui:border-amber-200 ui:dark:border-amber-800"
      >
        <p class="ui:text-sm ui:text-amber-800 ui:dark:text-amber-200">
          {$t('settings.auth.login.email_password_disabled_message')}
        </p>
      </div>
    {/if}
  </div>
</AuthUI>
