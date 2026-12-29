<script lang="ts">
  import AlertCircleIcon from '@lucide/svelte/icons/alert-circle';
  import CheckIcon from '@lucide/svelte/icons/check';
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import ListChecksIcon from '@lucide/svelte/icons/list-checks';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import PlayIcon from '@lucide/svelte/icons/play';
  import { renderMarkdown } from '$features/ai-assistant/utils/markdown';
  import {
    getMentionRoute,
    renderMentions,
    type MentionRef,
    type MentionTarget
  } from '$features/ai-assistant/utils/mentions';
  import { getWriterNotes } from '$features/ai-assistant/utils/writer-notes';
  import AgentWork from '$features/ai-assistant/agent-work.svelte';
  import PlanCard from '$features/ai-assistant/plan-card.svelte';
  import ChatImageViewer from '$features/ai-assistant/chat-image-viewer.svelte';
  import TemplateFormCard from '$features/ai-assistant/template-form-card.svelte';
  import DiscoveryFormCard from '$features/ai-assistant/discovery-form-card.svelte';
  import CambioConEntregasCard, {
    esPropuestaConEntregas
  } from '$features/ai-assistant/cambio-con-entregas-card.svelte';
  import { isTemplateFormResolved } from '$features/ai-assistant/utils/template-form-resolved';
  import { isDiscoveryFormResolved } from '$features/ai-assistant/utils/discovery-form-resolved';
  import { mergeTemplateFieldsWithRegistry } from '$features/ai-assistant/utils/template-fields';
  import ToolLine from '$features/ai-assistant/utils/tool-line.svelte';
  import {
    getCompletedToolLine,
    getPendingToolI18nKey,
    getPendingToolI18nVars,
    getPendingToolLine,
    type NombrarPorId,
    type ProgressStep
  } from '$features/ai-assistant/utils/tool-labels';
  import { idDelPlan } from '$features/ai-assistant/utils/plan-summary';
  import { aprobacionVigente } from '$features/ai-assistant/utils/aprobacion';
  import { mensajeDeControl } from '$features/ai-assistant/utils/mensajes-de-control';
  import type { CoursePlan } from '$features/ai-assistant/utils/course-plan';
  import type { PlanMostrado } from '$features/ai-assistant/utils/plan-screen.svelte';
  import type { Cierre } from '$features/ai-assistant/utils/agent-moment';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { formatChatMessageFullDate, formatChatMessageTime } from '$lib/utils/functions/date';
  import {
    getAgentToolName,
    getAgentToolInput,
    getAgentToolResult,
    getAgentToolStatus,
    isAgentToolPart
  } from '$features/ai-assistant/utils/tool-parts';
  import type { AiAssistantMessage, AiAssistantMessageMetadata } from '$features/ai-assistant/utils/types';
  import type { CourseTemplateId, TemplateFormField } from '@cio/ai-assistant';

  interface Props {
    message: AiAssistantMessage;
    messages: AiAssistantMessage[];
    courseId: string;
    isStreaming: boolean;
    isLast?: boolean;
    /** Cuándo empezó la ronda en curso, para el contador de la línea viva. */
    startedAt?: number | null;
    nombrar?: NombrarPorId;
    /** Id de la versión más nueva del plan en la conversación. */
    latestPlanId: string | null;
    onOpenPlan: (plan: PlanMostrado) => void;
    /** Abre el plan vigente, desde la fila de avance de la construcción. */
    onOpenLatestPlan?: () => void;
    onSubmitTemplateAnswers: (payload: {
      templateId: CourseTemplateId;
      answers: Record<string, string>;
      fields: TemplateFormField[];
    }) => void;
    onSkipTemplateForm: (payload: { templateId: CourseTemplateId }) => void;
    onSubmitDiscoveryAnswers: (payload: {
      formId: string;
      answers: Record<string, string>;
      fields: TemplateFormField[];
    }) => void;
    onSkipDiscoveryForm: (payload: { formId: string }) => void;
    onRetryStep?: (step: ProgressStep) => void;
    /**
     * Gets what the agent wrote along with the route, so the click can check it
     * against a fresher course than the one this render saw.
     */
    onMentionClick: (route: string, mention?: MentionRef) => void;
    /** The course items the agent's links are checked against. See `resolveMention`. */
    mentionTargets?: MentionTarget[];
    /** Pedirle al asistente que ponga una imagen adjunta en la lección abierta. */
    onUseImageInLesson?: (url: string) => void;
    /**
     * Si el documento adjunto es una fuente del curso. El chat adjunta sola la
     * última fuente en cada mensaje; mostrarla como si el docente la hubiera
     * elegido repetía el mismo nombre debajo de cada pregunta.
     */
    esFuenteDelCurso?: (documentId: string) => boolean;
  }

  let {
    message,
    messages,
    courseId,
    isStreaming,
    isLast = false,
    startedAt = null,
    nombrar,
    latestPlanId,
    onOpenPlan,
    onOpenLatestPlan,
    onSubmitTemplateAnswers,
    onSkipTemplateForm,
    onSubmitDiscoveryAnswers,
    onSkipDiscoveryForm,
    onRetryStep,
    onMentionClick,
    mentionTargets,
    onUseImageInLesson,
    esFuenteDelCurso
  }: Props = $props();

  function localizePendingTool(toolName: string): string {
    const vars = getPendingToolI18nVars(toolName);
    const key = getPendingToolI18nKey(toolName);

    return t.get(key, vars ?? {});
  }

  function handleBubbleClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const mentionLink = target.closest('[data-mention-route]') as HTMLElement | null;

    if (mentionLink) {
      event.preventDefault();
      const route = mentionLink.dataset.mentionRoute;
      const { mentionType, mentionId, mentionTitle } = mentionLink.dataset;
      const mention =
        mentionType === 'lesson' || mentionType === 'exercise' || mentionType === 'section'
          ? { type: mentionType, id: mentionId ?? '', title: mentionTitle ?? '' }
          : undefined;

      if (route) {
        onMentionClick(route, mention);
      }
    }
  }

  const messageAttachment = $derived((message.metadata as AiAssistantMessageMetadata | undefined)?.attachment);
  const mostrarAdjunto = $derived(!!messageAttachment && !esFuenteDelCurso?.(messageAttachment.documentId));

  // What the lesson writer could not cover, read from the tool results rather
  // than left to the agent to repeat. See `getWriterNotes`.
  const writerNotes = $derived(message.role === 'assistant' ? getWriterNotes(message.parts ?? []) : []);

  /** Tool parts rendered in a second pass so narrative text always appears above them (stream order often emits tools first). */
  function isDeferredPlanPart(part: Record<string, unknown>) {
    if (!isAgentToolPart(part)) {
      return false;
    }

    const name = getAgentToolName(part);

    return (
      name === 'generate_course_plan' ||
      name === 'ask_template_questions' ||
      name === 'ask_discovery_questions' ||
      // Un cambio que toca notas y espera a la docente es una decisión suya,
      // no un paso del trabajo: va como tarjeta, a la vista.
      esPropuestaConEntregas(getAgentToolResult(part))
    );
  }

  function truncateErrorText(errorText: string): string {
    // Show just the summary before the raw Value JSON dump
    const valueIndex = errorText.indexOf(' Value: ');
    if (valueIndex !== -1) {
      return errorText.slice(0, valueIndex);
    }

    return errorText.length > 120 ? errorText.slice(0, 120) + '…' : errorText;
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
  }

  function getPartErrorText(part: unknown): string | undefined {
    return (part as { errorText?: string }).errorText;
  }

  /**
   * Split the assistant's prose into "narration while working" and "the reply".
   *
   * Everything the model wrote BEFORE its last tool call was said mid-task —
   * "Both items are now in place. Now let me verify the final state…" — and used
   * to be hoisted to the top of the bubble, so a build turn read as a wall of the
   * model thinking out loud. What comes after the last tool call is the answer.
   *
   * Structural, not keyword-based: MiniMax emits this as plain `text` parts
   * (zero `reasoning` parts exist in the stored history), sometimes in English
   * mid-Spanish conversation, so no phrase list would hold. Real `reasoning`
   * parts —Gemini's thought summaries— are folded in too.
   */
  const partsSplit = $derived.by(() => {
    const parts = (message.parts ?? []) as Array<Record<string, unknown>>;
    let lastToolIndex = -1;
    let lastTextIndex = -1;

    parts.forEach((part, index) => {
      // Self-rendered tools (the plan card, the question forms) are the
      // deliverable, not work in progress. Counting them here would file the
      // model's intro — "Here's the plan I put together:" — as narration and
      // hide it above its own card.
      if (isAgentToolPart(part) && !isDeferredPlanPart(part)) lastToolIndex = index;
      if (part.type === 'text') lastTextIndex = index;
    });

    /**
     * Where the working-out stops and the answer starts.
     *
     * The last tool call when there is one. When there isn't, falling back to
     * the last text part keeps a turn that never called a tool from rendering
     * its entire chain-of-thought as the reply. A single text part stays whole:
     * with nothing to split on, guessing would be worse than showing it.
     */
    const narrationBoundary = lastToolIndex >= 0 ? lastToolIndex : lastTextIndex;

    const thinking: string[] = [];
    const reply: Array<Record<string, unknown>> = [];

    parts.forEach((part, index) => {
      const type = typeof part.type === 'string' ? part.type : '';

      if (type === 'reasoning' && typeof part.text === 'string') {
        thinking.push(part.text);
        return;
      }

      if (type !== 'text') return;

      if (index < narrationBoundary) thinking.push(part.text as string);
      else reply.push(part);
    });

    // A round cut short by the step limit can end on narration with no reply at
    // all. Promote the last block so the message is never blank.
    if (reply.length === 0 && thinking.length > 0 && lastTextIndex >= 0) {
      const promoted = thinking.pop() as string;
      return { thinking, reply: [{ type: 'text', text: promoted }] };
    }

    return { thinking, reply };
  });

  const thinkingBlocks = $derived(
    message.role === 'assistant' ? partsSplit.thinking.filter((block) => block?.trim()) : []
  );
  const inlineParts = $derived(
    message.role === 'assistant'
      ? partsSplit.reply
      : (message.parts ?? []).filter((part) => {
          const record = part as { type?: string; text?: string };
          return record.type === 'text' && !!record.text?.trim();
        })
  );

  /** Plan and form cards, with their position in `parts` so a plan version keeps a stable id. */
  const deferredPlanParts = $derived(
    (message.parts ?? []).flatMap((part, index) =>
      isDeferredPlanPart(part as Record<string, unknown>) ? [{ part, index }] : []
    )
  );

  // Build progress measured by the server (plan reconciled against the live
  // course once the round's writes landed), carried on the finish metadata.
  const planProgress = $derived(message.role === 'assistant' ? message.metadata?.planProgress : undefined);
  const showPlanProgress = $derived(!!planProgress && planProgress.total > 0);
  const progressPercent = $derived(
    planProgress && planProgress.total > 0 ? Math.round((planProgress.completed / planProgress.total) * 100) : 0
  );

  /**
   * Lo que el servidor vio cambiar en la ronda.
   *
   * Ya NO se dibuja en el chat, y tampoco la lista de preguntas a revisar
   * (`questionsToReview`): eran detalle de control interno a la vista de la
   * docente. Siguen viajando en la metadata del mensaje —quedan guardadas con la
   * conversación— y en la auditoría (`auditoria-del-asistente.ts`). Acá sólo se
   * usa para que la advertencia de abajo sepa si la ronda cambió algo.
   */
  const roundChanges = $derived(
    message.role === 'assistant' && Array.isArray(message.metadata?.roundChanges)
      ? message.metadata.roundChanges.filter((linea): linea is string => typeof linea === 'string' && !!linea.trim())
      : []
  );

  /** La ronda cerró por el «Detener» de la docente. Ver `stoppedByTeacher`. */
  const stoppedByTeacher = $derived(message.role === 'assistant' && message.metadata?.stoppedByTeacher === true);

  /**
   * Lo que el mensaje dice haber cambiado y el servidor no vio cambiar.
   *
   * Leído a la defensiva como `roundChanges`. Se dibuja como advertencia: el
   * texto del asistente ya está a la vista, y lo único que se puede garantizar
   * es que la docente vea la diferencia antes de darlo por hecho.
   */
  const unverifiedClaims = $derived.by(() => {
    const crudo = message.role === 'assistant' ? message.metadata?.unverifiedClaims : undefined;

    if (!crudo || typeof crudo !== 'object') return null;

    const pieces = Array.isArray(crudo.pieces)
      ? crudo.pieces.filter((pieza): pieza is string => typeof pieza === 'string' && !!pieza.trim())
      : [];
    const questions = crudo.questions === true;

    return pieces.length > 0 || questions ? { pieces, questions } : null;
  });

  /**
   * Las lecciones que reescribió enteras y que su mensaje no cuenta. Leído a la
   * defensiva, como lo de arriba. Ver `reescrituras-sin-decir.ts`.
   */
  const reescriturasCalladas = $derived(
    message.role === 'assistant' && Array.isArray(message.metadata?.unreportedRewrites)
      ? message.metadata.unreportedRewrites.filter(
          (leccion): leccion is { id?: string; title: string } =>
            !!leccion && typeof leccion.title === 'string' && !!leccion.title.trim()
        )
      : []
  );

  const isStreamingThisMessage = $derived(isStreaming && isLast && message.role === 'assistant');
  const hasToolParts = $derived((message.parts ?? []).some((part) => isAgentToolPart(part)));

  const hasAssistantContent = $derived(
    isStreamingThisMessage ||
      inlineParts.length > 0 ||
      deferredPlanParts.length > 0 ||
      thinkingBlocks.length > 0 ||
      hasToolParts ||
      writerNotes.length > 0 ||
      !!unverifiedClaims ||
      reescriturasCalladas.length > 0 ||
      stoppedByTeacher ||
      showPlanProgress
  );

  /**
   * Markdown is re-parsed and its entire subtree replaced on every token. So
   * while THIS message is streaming, sample the parts on a fixed cadence instead
   * of rendering every token: the same text arrives at the same speed, it just
   * stops re-laying out between frames. Once streaming ends we render
   * `inlineParts` directly, so the final content is never a stale sample.
   */
  const STREAM_RENDER_INTERVAL_MS = 90;

  let sampledParts = $state<typeof inlineParts>([]);
  let lastSampleAt = 0;

  $effect(() => {
    const parts = inlineParts;

    if (!isStreamingThisMessage) return;

    const waitMs = STREAM_RENDER_INTERVAL_MS - (Date.now() - lastSampleAt);

    // First token of a turn commits immediately.
    if (waitMs <= 0) {
      lastSampleAt = Date.now();
      sampledParts = parts;
      return;
    }

    // Trailing commit: without it the last tokens before a pause would wait for
    // a token that never comes.
    const timer = setTimeout(() => {
      lastSampleAt = Date.now();
      sampledParts = parts;
    }, waitMs);

    return () => clearTimeout(timer);
  });

  const partsToRender = $derived(isStreamingThisMessage ? sampledParts : inlineParts);

  /**
   * El plan de este mensaje ya se aprobó: con una aprobación posterior que tuvo
   * respuesta, o que está en vuelo. Una aprobación que falló no cuenta: la
   * tarjeta vuelve a «Propuesto» y el botón de aprobar vuelve a estar. Ver
   * `aprobacionVigente`.
   */
  const planAlreadyImplemented = $derived.by(() => {
    const selfIndex = messages.indexOf(message);
    if (selfIndex < 0) return false;

    return aprobacionVigente(messages, selfIndex, isStreaming) !== null;
  });

  /**
   * Cómo terminó esta respuesta, para el resumen de la línea del agente.
   *
   * Lo decide el globo porque es el que ve la conversación entera: si el
   * formulario ya se respondió más abajo, o si el plan ya se aprobó. Lo que le
   * toca a la docente gana sobre «Listo»: una respuesta que dejó preguntas sin
   * responder no terminó para ella.
   */
  const cierre = $derived.by((): Cierre | null => {
    if (message.role !== 'assistant' || isStreamingThisMessage) return null;
    if (stoppedByTeacher) return { tipo: 'PARADO' };

    let preguntas = 0;
    let planPorAprobar = false;

    for (const { part, index } of deferredPlanParts) {
      const nombre = getAgentToolName(part);

      if (getAgentToolStatus(part) !== 'completed') continue;

      const datos = (getAgentToolResult(part) ?? getAgentToolInput(part)) as
        | { formId?: string; templateId?: CourseTemplateId; fields?: unknown[] }
        | undefined;

      if (nombre === 'ask_discovery_questions' && datos?.formId && !isDiscoveryFormResolved(messages, datos.formId)) {
        preguntas += Math.max(1, datos.fields?.length ?? 0);
      } else if (
        nombre === 'ask_template_questions' &&
        datos?.templateId &&
        !isTemplateFormResolved(messages, datos.templateId)
      ) {
        preguntas += Math.max(1, datos.fields?.length ?? 0);
      } else if (
        nombre === 'generate_course_plan' &&
        idDelPlan(message.id, part, index) === latestPlanId &&
        !planAlreadyImplemented
      ) {
        planPorAprobar = true;
      }
    }

    if (preguntas > 0) return { tipo: 'PREGUNTA', preguntas };
    if (planPorAprobar) return { tipo: 'POR_APROBAR' };
    // Lo que quedó por hacer es del último mensaje: uno de antes ya se continuó.
    if (isLast && message.metadata?.continuation) return { tipo: 'POR_SEGUIR' };

    return { tipo: 'LISTO' };
  });

  /** La hora del mensaje: la que selló el servidor al terminar la respuesta, o la de cuando lo mandó la docente. */
  const momentoDelMensaje = $derived(
    message.role === 'assistant'
      ? isStreamingThisMessage
        ? undefined
        : message.metadata?.finishedAt
      : message.metadata?.sentAt
  );
  const horaDelMensaje = $derived(
    formatChatMessageTime(momentoDelMensaje, (hora) => $t('ai_assistant.activity.yesterday_at', { time: hora }))
  );

  /**
   * Si este mensaje es un gesto del docente —aprobar el plan, «Continuar»— y no
   * algo que escribió. Se dibuja como una ficha: el texto fijo que viaja al
   * modelo no es lo que la docente dijo. Ver `mensajes-de-control.ts`.
   */
  const control = $derived(mensajeDeControl(message));

  interface ImagenAdjunta {
    url: string;
    nombre: string;
  }

  const imagenes = $derived.by((): ImagenAdjunta[] => {
    if (message.role !== 'user') return [];

    return (message.parts ?? []).flatMap((part) => {
      const archivo = part as { type?: string; mediaType?: string; url?: string; filename?: string };

      return archivo.type === 'file' && archivo.mediaType?.startsWith('image/') && archivo.url
        ? [{ url: archivo.url, nombre: archivo.filename || 'imagen' }]
        : [];
    });
  });

  let imagenEnGrande = $state<ImagenAdjunta | null>(null);
  let visorAbierto = $state(false);

  function verImagen(imagen: ImagenAdjunta) {
    imagenEnGrande = imagen;
    visorAbierto = true;
  }

  const textoDeLaRespuesta = $derived(
    message.role === 'assistant'
      ? inlineParts
          .map((part) => (typeof part.text === 'string' ? part.text : ''))
          .join('\n\n')
          .trim()
      : ''
  );

  async function copiarRespuesta() {
    try {
      await navigator.clipboard.writeText(textoDeLaRespuesta);
      snackbar.success(t.get('ai_assistant.activity.copied'));
    } catch {
      // Sin permiso de portapapeles no hay nada que avisar.
    }
  }
</script>

<div
  data-role={message.role}
  class="group/mensaje flex flex-col gap-2 {message.role === 'user' ? 'items-end' : 'items-stretch'}"
>
  {#if message.role === 'user'}
    {#if imagenes.length > 0}
      <div class="flex max-w-[85%] flex-wrap justify-end gap-1.5">
        {#each imagenes as imagen, indice (`${imagen.url}-${indice}`)}
          <button
            type="button"
            class="block overflow-hidden rounded-xl border transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            onclick={() => verImagen(imagen)}
            title={imagen.nombre}
          >
            <img
              src={imagen.url}
              alt={$t('ai_assistant.attachments.image_alt', { name: imagen.nombre })}
              loading="lazy"
              class="block object-cover {imagenes.length === 1 ? 'max-h-48 max-w-60' : 'size-24'}"
            />
          </button>
        {/each}
      </div>
    {/if}

    {#if mostrarAdjunto && messageAttachment}
      <div class="ui:text-muted-foreground flex max-w-[85%] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
        <FileTextIcon size={12} class="shrink-0" />
        <span class="min-w-0 truncate">{messageAttachment.name}</span>
      </div>
    {/if}

    {#if control}
      <div
        class="ui:text-muted-foreground inline-flex max-w-[85%] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
        data-control={control}
      >
        {#if control === 'aprobacion'}
          <CircleCheckIcon size={12} class="shrink-0 text-green-600 dark:text-green-400" />
          {$t('ai_assistant.control_message.plan_approved')}
        {:else}
          <PlayIcon size={12} class="ui:text-primary shrink-0" />
          {$t('ai_assistant.control_message.continue_build')}
        {/if}
      </div>
    {:else if inlineParts.length > 0}
      <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
      <div class="ui:bg-muted max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm" onclick={handleBubbleClick}>
        {#each inlineParts as part, partIndex (partIndex)}
          <div class="ai-chat-prose prose prose-sm dark:prose-invert max-w-none break-words">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            {@html renderMentions(renderMarkdown(part.text as string), courseId, mentionTargets)}
          </div>
        {/each}
      </div>
    {/if}
  {:else if hasAssistantContent}
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div class="flex w-full min-w-0 flex-col gap-3 text-sm" onclick={handleBubbleClick}>
      <AgentWork
        {message}
        isLive={isStreamingThisMessage}
        startedAt={isLast ? startedAt : null}
        thoughts={thinkingBlocks}
        {cierre}
        {courseId}
        onNavigate={onMentionClick}
        {nombrar}
        {onRetryStep}
      />

      {#each partsToRender as part, partIndex (partIndex)}
        {#if part.type === 'text'}
          <div class="ai-chat-prose prose prose-sm dark:prose-invert max-w-none break-words">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            {@html renderMentions(renderMarkdown(part.text as string), courseId, mentionTargets)}
          </div>
        {/if}
      {/each}

      {#if writerNotes.length > 0}
        <div class="rounded-xl border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs" data-writer-notes>
          <p class="mb-1 font-medium">{$t('ai_assistant.writer_notes_title')}</p>
          <ul class="space-y-1">
            {#each writerNotes as item, noteIndex (noteIndex)}
              <li>
                {#if item.lessonId && item.title}
                  <button
                    type="button"
                    class="mention-link font-medium"
                    onclick={() => onMentionClick(getMentionRoute(courseId, 'lesson', item.lessonId))}
                  >
                    {item.title}</button
                  >:
                {/if}
                <span class="ui:text-muted-foreground">{item.note}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#each deferredPlanParts as { part, index } (index)}
        {@const toolName = getAgentToolName(part)}
        {@const toolResult = getAgentToolResult(part)}
        {@const toolStatus = getAgentToolStatus(part)}
        {@const errorText = getPartErrorText(part)}
        {#if toolStatus === 'completed' && esPropuestaConEntregas(toolResult)}
          <CambioConEntregasCard propuesta={toolResult} {courseId} />
        {:else if toolName === 'generate_course_plan' && toolStatus === 'completed'}
          {@const planId = idDelPlan(message.id, part, index)}
          <!--
            Aprobar marca como aprobada sólo la versión vigente: con la marca por
            mensaje, cualquier aprobación posterior encendía «Aprobado» también en
            las versiones que el docente descartó al pedir cambios.
          -->
          <PlanCard
            plan={toolResult as CoursePlan}
            isLatest={planId === latestPlanId}
            implemented={planAlreadyImplemented && planId === latestPlanId}
            onOpen={() => onOpenPlan({ id: planId, plan: toolResult as CoursePlan })}
          />
        {:else if toolName === 'ask_template_questions' && (toolStatus === 'completed' || toolStatus === 'in_progress')}
          {@const merged = (toolResult ?? getAgentToolInput(part)) as
            | { templateId?: CourseTemplateId; fields?: TemplateFormField[] }
            | undefined}
          {#if merged?.templateId}
            {@const canonicalFields = mergeTemplateFieldsWithRegistry(merged.templateId, merged.fields)}
            {#if canonicalFields.length > 0}
              <TemplateFormCard
                templateId={merged.templateId}
                fields={canonicalFields}
                allMessages={messages}
                submitted={isTemplateFormResolved(messages, merged.templateId)}
                disableFormInputs={toolStatus === 'in_progress'}
                onSubmit={onSubmitTemplateAnswers}
                onSkip={onSkipTemplateForm}
              />
            {/if}
          {/if}
        {:else if toolName === 'ask_discovery_questions' && (toolStatus === 'completed' || toolStatus === 'in_progress')}
          {@const data = (toolResult ?? getAgentToolInput(part)) as
            | { formId?: string; title?: string; intro?: string; fields?: TemplateFormField[] }
            | undefined}
          {#if data?.formId && data?.fields?.length}
            <DiscoveryFormCard
              formId={data.formId}
              fields={data.fields}
              title={data.title}
              intro={data.intro}
              allMessages={messages}
              submitted={isDiscoveryFormResolved(messages, data.formId)}
              disableFormInputs={toolStatus === 'in_progress'}
              onSubmit={onSubmitDiscoveryAnswers}
              onSkip={onSkipDiscoveryForm}
            />
          {/if}
        {:else if toolStatus === 'failed' && toolName}
          <div class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
            <AlertCircleIcon size={12} class="shrink-0 text-red-500" />
            <span class="min-w-0 flex-1 truncate text-red-600 dark:text-red-400">
              {#if errorText}
                {truncateErrorText(errorText)}
              {:else}
                {$t('ai_assistant.run_failed_after', { action: localizePendingTool(toolName) })}
              {/if}
            </span>
            {#if errorText}
              <button
                type="button"
                class="ui:text-muted-foreground ml-1 shrink-0 cursor-pointer hover:text-red-500"
                title={$t('ai_assistant.copy_full_error')}
                onclick={() => copyToClipboard(errorText)}
              >
                <CopyIcon size={11} />
              </button>
            {/if}
          </div>
        {:else if toolStatus === 'completed' && toolName && toolName !== 'generate_course_plan'}
          <div class="flex items-center gap-2 text-xs">
            <CheckIcon size={12} class="ui:text-primary shrink-0" />
            <ToolLine line={getCompletedToolLine(toolName, toolResult)} {courseId} onNavigate={onMentionClick} />
          </div>
        {:else if toolStatus === 'pending' && toolName}
          <div class="ui:text-muted-foreground flex items-center gap-2 text-xs">
            <CircleIcon size={12} class="shrink-0" />
            <ToolLine line={getPendingToolLine(toolName)} {courseId} onNavigate={onMentionClick} />
          </div>
        {:else if toolStatus === 'in_progress' && toolName === 'generate_course_plan' && !isStreamingThisMessage}
          <div class="ui:text-muted-foreground flex items-center gap-2 text-xs">
            <LoaderIcon size={12} class="shrink-0 animate-spin" />
            <ToolLine line={getPendingToolLine(toolName)} {courseId} onNavigate={onMentionClick} />
          </div>
        {/if}
      {/each}

      <!-- La ronda que cerró por «Detener» lo dice en el resumen de arriba: «Lo paraste en el paso N». -->

      {#if unverifiedClaims}
        <div
          role="note"
          class="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <p class="font-medium">{$t('ai_assistant.unverified_claims.title')}</p>
          <ul class="mt-1 space-y-0.5">
            {#each unverifiedClaims.pieces as pieza (pieza)}
              <li>{$t('ai_assistant.unverified_claims.piece', { title: pieza })}</li>
            {/each}
            {#if unverifiedClaims.questions}
              <li>{$t('ai_assistant.unverified_claims.questions')}</li>
            {/if}
            {#if roundChanges.length === 0}
              <li>{$t('ai_assistant.unverified_claims.nothing_changed')}</li>
            {/if}
          </ul>
        </div>
      {/if}

      {#if reescriturasCalladas.length > 0}
        <div
          role="note"
          data-reescrituras-calladas
          class="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <p class="font-medium">
            {$t('ai_assistant.unreported_rewrites.title', { count: reescriturasCalladas.length })}
          </p>
          <ul class="mt-1 space-y-0.5">
            {#each reescriturasCalladas as leccion, indice (indice)}
              <li>
                {#if leccion.id}
                  <button
                    type="button"
                    class="mention-link font-medium"
                    onclick={() => onMentionClick(getMentionRoute(courseId, 'lesson', leccion.id ?? ''))}
                  >
                    {leccion.title}
                  </button>
                {:else}
                  {leccion.title}
                {/if}
              </li>
            {/each}
          </ul>
          <p class="mt-1">{$t('ai_assistant.unreported_rewrites.how_to_undo')}</p>
        </div>
      {/if}

      {#if showPlanProgress && planProgress}
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors hover:bg-(--muted) disabled:pointer-events-none"
          onclick={() => onOpenLatestPlan?.()}
          disabled={!onOpenLatestPlan || !latestPlanId}
        >
          <ListChecksIcon size={16} class="ui:text-primary shrink-0" />
          <span class="flex min-w-0 flex-1 flex-col gap-1.5">
            <span class="flex items-center justify-between gap-2 text-xs">
              <span class="font-medium">{$t('ai_assistant.todo_checklist.title')}</span>
              <span class="ui:text-muted-foreground tabular-nums">
                {$t('ai_assistant.plan_screen.progress', {
                  completed: planProgress.completed,
                  total: planProgress.total
                })}
              </span>
            </span>
            <span class="block h-1 w-full overflow-hidden rounded-full bg-(--muted)">
              <span class="block h-full rounded-full bg-(--primary) transition-all duration-300" style="width: {progressPercent}%"
              ></span>
            </span>
          </span>
          {#if onOpenLatestPlan && latestPlanId}
            <span class="ui:text-primary shrink-0 text-xs font-medium">{$t('ai_assistant.plan_screen.open')}</span>
          {/if}
        </button>
      {/if}

      {#if !isStreamingThisMessage && (textoDeLaRespuesta || horaDelMensaje)}
        <div class="flex items-center gap-1">
          {#if textoDeLaRespuesta}
            <button
              type="button"
              class="ui:text-muted-foreground inline-flex size-7 items-center justify-center rounded-md opacity-60 transition group-hover/mensaje:opacity-100 hover:bg-(--muted) hover:text-(--foreground) focus-visible:opacity-100"
              title={$t('ai_assistant.activity.copy_reply')}
              aria-label={$t('ai_assistant.activity.copy_reply')}
              onclick={copiarRespuesta}
            >
              <CopyIcon size={14} />
            </button>
          {/if}
          {#if horaDelMensaje}
            <time
              class="ui:text-muted-foreground text-xs tabular-nums"
              datetime={momentoDelMensaje}
              title={formatChatMessageFullDate(momentoDelMensaje)}
              data-testid="message-time"
            >
              {horaDelMensaje}
            </time>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if message.role === 'user' && horaDelMensaje}
    <time
      class="ui:text-muted-foreground -mt-1 text-xs tabular-nums"
      datetime={momentoDelMensaje}
      title={formatChatMessageFullDate(momentoDelMensaje)}
      data-testid="message-time"
    >
      {horaDelMensaje}
    </time>
  {/if}
</div>

{#if imagenEnGrande}
  <ChatImageViewer
    bind:open={visorAbierto}
    url={imagenEnGrande.url}
    name={imagenEnGrande.nombre}
    onUseInLesson={onUseImageInLesson}
  />
{/if}

<style>
  /* Reset global `apps/dashboard/src/app.css` `.prose p { mb-4 }` for chat bubbles */
  :global(.ai-chat-prose.prose p) {
    margin-bottom: 0;
  }

  /* Sin el margen global los párrafos quedaban pegados: un respiro entre bloques. */
  :global(.ai-chat-prose.prose > * + *) {
    margin-top: 0.6em;
  }

  :global(.mention-link) {
    display: inline;
    cursor: pointer;
    font-weight: 500;
    text-decoration: underline;
    text-decoration-style: dotted;
    text-underline-offset: 2px;
    border-radius: 0.125rem;
    transition: opacity 0.15s;
  }

  :global(.mention-link:hover) {
    opacity: 0.8;
  }
</style>
