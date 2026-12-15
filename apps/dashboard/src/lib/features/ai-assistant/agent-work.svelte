<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import AlertCircleIcon from '@lucide/svelte/icons/alert-circle';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
  import AgentStatusIcon from '$features/ai-assistant/agent-status-icon.svelte';
  import AgentStepDots from '$features/ai-assistant/agent-step-dots.svelte';
  import ToolLine from '$features/ai-assistant/utils/tool-line.svelte';
  import { renderMarkdown } from '$features/ai-assistant/utils/markdown';
  import { actividadDelAgente, duracionLegible } from '$features/ai-assistant/utils/activity';
  import { iconoDelMomento, pasosDelMensaje, type Cierre } from '$features/ai-assistant/utils/agent-moment';
  import { getAgentStepsForMessage } from '$features/ai-assistant/utils/tool-parts';
  import type { NombrarPorId, ProgressStep } from '$features/ai-assistant/utils/tool-labels';
  import type { AiAssistantMessage } from '$features/ai-assistant/utils/types';
  import { t } from '$lib/utils/functions/translations';

  /**
   * Lo que el agente hizo en una respuesta, y lo que está haciendo mientras la escribe.
   *
   * Es la línea del agente de la plataforma de RRHH, para que las dos se lean
   * igual: el ícono de lo que hace ahora, la frase y un punto por paso, siempre
   * del mismo alto.
   *
   * Mientras trabaja: el ícono de lo que hace (piensa, consulta, cambia, redacta,
   * responde), la acción concreta —«Leyendo "Manual.pdf"»—, «paso N» con los
   * segundos, y debajo un punto por paso. La frase nueva sube desde abajo, sin
   * mover la línea.
   *
   * Al terminar queda como resumen: «Listo · 4 pasos · 59 s», o lo que le toca a
   * la docente —«Te hice 3 preguntas», «Falta que apruebes el plan»—. Se
   * despliega con el razonamiento y las acciones: el detalle queda a un clic y no
   * compite con la respuesta, que es lo que la docente vino a leer.
   */
  interface Props {
    message: AiAssistantMessage | null;
    /** Esta respuesta se está escribiendo ahora. */
    isLive: boolean;
    /** Cuándo empezó la ronda, para el contador en vivo. */
    startedAt?: number | null;
    /** Lo que el modelo escribió mientras trabajaba, antes de su última acción. */
    thoughts?: string[];
    /** Cómo terminó, si terminó. Lo decide quien ve la conversación entera (si el plan ya se aprobó, por ejemplo). */
    cierre?: Cierre | null;
    courseId: string;
    onNavigate: (route: string) => void;
    nombrar?: NombrarPorId;
    /** Reintentar sólo la acción que falló. Sin esto no se ofrece. */
    onRetryStep?: (step: ProgressStep) => void;
  }

  let {
    message,
    isLive,
    startedAt = null,
    thoughts = [],
    cierre = null,
    courseId,
    onNavigate,
    nombrar,
    onRetryStep
  }: Props = $props();

  const actividad = $derived(actividadDelAgente((message?.parts ?? []) as unknown[], nombrar));
  const pasos = $derived(message ? pasosDelMensaje(message.parts ?? []) : []);
  const steps = $derived(message ? getAgentStepsForMessage(message) : []);
  const durationMs = $derived(message?.metadata?.durationMs);

  /** Terminada sin un cierre dicho, terminó bien. */
  const cierreFinal = $derived<Cierre>(cierre ?? { tipo: 'LISTO' });
  const icono = $derived(iconoDelMomento(actividad.ahora, isLive ? null : cierreFinal));

  let expanded = $state(false);
  let reloj = $state(Date.now());

  $effect(() => {
    if (!isLive) return;

    reloj = Date.now();
    const intervalo = setInterval(() => (reloj = Date.now()), 1000);

    return () => clearInterval(intervalo);
  });

  const segundosEnVivo = $derived(startedAt ? Math.max(0, Math.floor((reloj - startedAt) / 1000)) : null);

  const duracion = $derived.by(() => {
    if (typeof durationMs !== 'number') return null;

    const { minutos, segundos } = duracionLegible(durationMs);

    return minutos > 0
      ? $t('ai_assistant.activity.duration_minutes', { minutes: minutos, seconds: segundos })
      : $t('ai_assistant.activity.duration_seconds', { seconds: Math.max(1, segundos) });
  });

  /** La frase del resumen: cómo terminó, en palabras de la docente. */
  const fraseDelCierre = $derived.by(() => {
    const n = pasos.length;
    const enPasos = n > 0 ? $t('ai_assistant.activity.steps', { count: n }) : null;

    switch (cierreFinal.tipo) {
      case 'PREGUNTA':
        return $t('ai_assistant.activity.asked', { count: cierreFinal.preguntas });
      case 'POR_APROBAR':
        return $t('ai_assistant.activity.plan_to_approve');
      case 'POR_CONFIRMAR':
        return $t('ai_assistant.activity.to_confirm', { count: cierreFinal.cambios });
      case 'PARADO':
        return $t('ai_assistant.activity.stopped', { count: n });
      case 'POR_SEGUIR':
        return [$t('ai_assistant.activity.more_to_do'), enPasos].filter(Boolean).join(' · ');
      case 'FALLO':
        return $t('ai_assistant.activity.failed', { count: n });
      default:
        return [$t('ai_assistant.activity.done'), enPasos, duracion].filter(Boolean).join(' · ');
    }
  });

  /** La clave de la frase en vivo: al cambiar, la frase nueva sube desde abajo. */
  const claveDeLaFrase = $derived(JSON.stringify(actividad.ahora));

  const hayDetalle = $derived(steps.length > 0 || thoughts.length > 0);
  // Como en RRHH: el resumen va si el agente hizo algo, o si el final no fue un «Listo» a secas.
  const mostrarResumen = $derived(!isLive && !!message && (hayDetalle || cierreFinal.tipo !== 'LISTO'));

  function stepRowKey(step: ProgressStep, index: number): string {
    return `${index}-${step.toolName ?? ''}-${step.status}-${JSON.stringify(step.line)}`;
  }
</script>

{#if isLive}
  <div data-testid="agent-line">
    <div class="flex h-7 min-w-0 items-center gap-2.5">
      <AgentStatusIcon {icono} />
      <div class="h-5 min-w-0 flex-1 overflow-hidden" role="status" aria-live="polite">
        {#key claveDeLaFrase}
          <span class="frase block truncate text-sm leading-5 font-medium">
            {#if actividad.ahora.tipo === 'herramienta'}
              <ToolLine line={actividad.ahora.linea} {courseId} {onNavigate} />
            {:else if actividad.ahora.tipo === 'escribiendo'}
              {$t('ai_assistant.activity.writing')}
            {:else if actividad.ahora.titulo}
              {actividad.ahora.titulo}
            {:else if pasos.length > 0}
              {$t('ai_assistant.activity.thinking_next')}
            {:else}
              {$t('ai_assistant.activity.thinking')}
            {/if}
          </span>
        {/key}
      </div>
      {#if pasos.length > 0}
        <span class="ui:text-muted-foreground shrink-0 text-[11px] font-bold tracking-wide uppercase">
          {$t('ai_assistant.activity.step_n', { count: pasos.length })}
        </span>
      {/if}
      {#if segundosEnVivo !== null}
        <span class="ui:text-muted-foreground shrink-0 text-xs tabular-nums">{segundosEnVivo} s</span>
      {/if}
    </div>
    <!-- El lugar de los puntos se guarda aunque todavía no haya ninguno: el alto no cambia. -->
    <div class="mt-1 ml-[38px]"><AgentStepDots {pasos} /></div>
  </div>
{/if}

{#if mostrarResumen}
  <div class="flex flex-col" data-testid="agent-receipt" data-cierre={cierreFinal.tipo}>
    <button
      type="button"
      class="ui:text-muted-foreground inline-flex w-fit items-center gap-2 rounded py-0.5 text-xs transition-colors hover:text-(--foreground) disabled:cursor-default disabled:hover:text-(--muted-foreground)"
      onclick={() => (expanded = !expanded)}
      aria-expanded={expanded}
      disabled={!hayDetalle}
    >
      <AgentStatusIcon {icono} size={20} />
      <span class={cierreFinal.tipo === 'LISTO' ? '' : 'font-medium text-(--foreground)'}>{fraseDelCierre}</span>
      {#if actividad.fallidos > 0}
        <span class="text-red-600 dark:text-red-400">
          · {$t('ai_assistant.activity.failed_steps', { count: actividad.fallidos })}
        </span>
      {/if}
      {#if hayDetalle}
        <ChevronRightIcon size={12} class="shrink-0 transition-transform duration-150 {expanded ? 'rotate-90' : ''}" />
      {/if}
    </button>
    {#if pasos.length > 0}
      <div class="mt-0.5 ml-7"><AgentStepDots {pasos} /></div>
    {/if}

    {#if expanded && hayDetalle}
      <div class="ui:border-border mt-1.5 mb-1 flex flex-col gap-3 border-l-2 py-1 pl-3">
        {#if thoughts.length > 0}
          <div class="flex flex-col gap-1.5">
            <p class="ui:text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
              {$t('ai_assistant.activity.thoughts')}
            </p>
            {#each thoughts as thought, index (index)}
              <div
                class="ai-chat-prose prose prose-sm dark:prose-invert ui:text-muted-foreground max-w-none text-xs break-words"
              >
                <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                {@html renderMarkdown(thought)}
              </div>
            {/each}
          </div>
        {/if}

        {#if steps.length > 0}
          <div class="flex flex-col gap-0.5">
            {#if thoughts.length > 0}
              <p class="ui:text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
                {$t('ai_assistant.activity.actions')}
              </p>
            {/if}
            {#each steps as step, index (stepRowKey(step, index))}
              <div class="flex min-w-0 items-center gap-2 py-0.5 text-xs">
                {#if step.status === 'completed'}
                  <CheckIcon size={12} class="ui:text-primary shrink-0" />
                {:else if step.status === 'in_progress'}
                  <LoaderIcon size={12} class="ui:text-primary shrink-0 animate-spin" />
                {:else if step.status === 'failed'}
                  <AlertCircleIcon size={12} class="shrink-0 text-red-500" />
                {:else}
                  <CircleIcon size={12} class="ui:text-muted-foreground shrink-0" />
                {/if}
                <span class="min-w-0 {step.status === 'pending' ? 'ui:text-muted-foreground' : ''}">
                  <ToolLine line={step.line} {courseId} {onNavigate} />
                </span>
                {#if step.status === 'failed' && onRetryStep && !isLive}
                  <button
                    type="button"
                    onclick={() => onRetryStep(step)}
                    class="ui:text-muted-foreground ml-auto flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-(--muted)"
                  >
                    <RotateCwIcon size={11} />
                    {$t('ai_assistant.retry_step')}
                  </button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  /* La frase nueva sube desde abajo, adentro de su caja: la línea no cambia de alto. */
  .frase {
    animation: frase-sube 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  }

  @keyframes frase-sube {
    from {
      transform: translateY(100%);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .frase {
      animation: none;
    }
  }
</style>
