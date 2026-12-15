<script lang="ts">
  import { puntosALaVista, type PasoDelAgente } from '$features/ai-assistant/utils/agent-moment';
  import { getPendingToolI18nKey, getPendingToolI18nVars } from '$features/ai-assistant/utils/tool-labels';
  import { t } from '$lib/utils/functions/translations';

  /**
   * Un punto por paso: hueco si consultó, lleno si cambió algo, titilando el que
   * está en curso, en rojo el que falló. Con muchos pasos se ven los últimos y un
   * «+N»: la fila no crece ni con cuarenta. Para quien no ve los puntos, la fila
   * entera se lee como «8 pasos: 3 consultas y 5 cambios».
   */
  interface Props {
    pasos: readonly PasoDelAgente[];
  }

  let { pasos }: Props = $props();

  const vista = $derived(puntosALaVista(pasos));

  const resumen = $derived.by(() => {
    const consultas = pasos.filter((paso) => paso.clase === 'CONSULTA').length;
    const cambios = pasos.length - consultas;
    const partes = [
      consultas > 0 ? $t('ai_assistant.activity.lookups', { count: consultas }) : null,
      cambios > 0 ? $t('ai_assistant.activity.changes', { count: cambios }) : null
    ].filter(Boolean);

    return `${$t('ai_assistant.activity.steps', { count: pasos.length })}${partes.length ? `: ${partes.join(' · ')}` : ''}`;
  });

  function titulo(paso: PasoDelAgente): string {
    return $t(getPendingToolI18nKey(paso.nombre), getPendingToolI18nVars(paso.nombre) ?? {});
  }
</script>

<span
  class="flex h-3.5 items-center gap-1.5 overflow-hidden"
  data-testid="agent-step-dots"
  role={pasos.length > 0 ? 'img' : undefined}
  aria-label={pasos.length > 0 ? resumen : undefined}
>
  {#if vista.antes > 0}
    <span class="ui:text-muted-foreground shrink-0 text-[11px] leading-[14px] font-bold">+{vista.antes}</span>
  {/if}
  {#each vista.puntos as paso, indice (vista.antes + indice)}
    <span
      class="punto"
      title={titulo(paso)}
      data-clase={paso.clase}
      data-en-curso={paso.enCurso || undefined}
      data-fallo={paso.fallo || undefined}
    ></span>
  {/each}
</span>

<style>
  .punto {
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border-radius: 9999px;
    border: 1.8px solid var(--primary);
    background: transparent;
  }

  .punto[data-clase='CAMBIO'] {
    background: var(--primary);
  }

  .punto[data-fallo] {
    border-color: #dc2626;
    background: #dc2626;
  }

  .punto[data-en-curso] {
    animation: titila 1s ease-in-out infinite;
  }

  @keyframes titila {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .punto[data-en-curso] {
      animation: none;
    }
  }
</style>
