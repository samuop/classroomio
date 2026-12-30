<script lang="ts">
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import InfoIcon from '@lucide/svelte/icons/info';
  import { nombrarCorreos } from '$features/org/utils/errores-de-importacion';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import type { AlreadyStudents } from '../utils/types';

  /**
   * A quienes ya tienen cuenta y acceso no se les manda ninguna invitación.
   * Queda a la vista (no es un cartel que se va) con lo que sí les sirve: el
   * enlace por donde entran, para pasárselo por donde la docente hable con ellos.
   */
  interface Props {
    already: AlreadyStudents;
    /** Dónde ya están: en el curso, en el programa o en la empresa. */
    titleKey?: string;
  }

  let { already, titleKey = 'audience.import.already_in_course' }: Props = $props();

  const count = $derived(already.emails.length);

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(already.accessUrl);
      snackbar.success('course.navItem.people.invite_modal.success');
    } catch {
      // Sin permiso de portapapeles no hay nada que avisar: el enlace está a la vista.
    }
  }
</script>

<Alert.Root variant="information">
  <InfoIcon />
  <Alert.Title class="break-words">{$t(titleKey, { count, emails: nombrarCorreos(already.emails) })}</Alert.Title>
  <Alert.Description>
    <p>{$t('audience.import.already_help', { count })}</p>
    <div class="mt-2 flex w-full flex-wrap items-center gap-2">
      <span class="min-w-0 break-all select-all" data-slot="access-url">{already.accessUrl}</span>
      <Button type="button" variant="outline" size="sm" onclick={copiarEnlace}>
        <CopyIcon />
        {$t('course.navItem.people.invite_modal.copy_link')}
      </Button>
    </div>
  </Alert.Description>
</Alert.Root>
