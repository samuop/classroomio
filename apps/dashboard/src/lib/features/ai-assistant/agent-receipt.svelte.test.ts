import { render, screen } from '@testing-library/svelte';
import type { ComponentProps } from 'svelte';
import { get } from 'svelte/store';

import MessageBubble from './message-bubble.svelte';
import { TEXTO_DE_APROBACION } from './utils/mensajes-de-control';
import { t } from '$lib/utils/functions/translations';
import type { AiAssistantMessage } from './utils/types';

/**
 * El resumen de la línea del agente y la hora de cada mensaje.
 *
 * ── Qué se fija ──────────────────────────────────────────────────────────────
 *
 * 1. Lo que le toca a la docente gana sobre «Listo»: una respuesta que dejó el
 *    plan sin aprobar lo dice, y deja de decirlo cuando se aprueba.
 * 2. Una respuesta con pasos dice cuántos y cuánto tardó, y los puntos se leen
 *    como consultas y cambios.
 * 3. Cada mensaje lleva su hora: la de la docente, la que selló al mandarlo; la
 *    del agente, la que selló el servidor al terminar. Un mensaje viejo, sin
 *    sello, no inventa una.
 *
 * Datos inventados.
 */

const decir = (clave: string, valores: Record<string, unknown> = {}) => get(t)(clave, valores);

const plan = {
  title: 'Caja en sucursales',
  sections: [
    {
      title: 'Apertura',
      order: 0,
      items: [{ type: 'lesson', title: 'Arqueo', description: 'Contar la caja.', order: 0, hasExercise: false }]
    }
  ]
};

const pedido: AiAssistantMessage = {
  id: 'u1',
  role: 'user',
  parts: [{ type: 'text', text: 'Armá un curso de caja para sucursales' }],
  metadata: { sentAt: '2026-12-15T11:49:00Z' }
};

const conPlan = {
  id: 'a1',
  role: 'assistant',
  parts: [{ type: 'tool-generate_course_plan', toolCallId: 'call-1', state: 'output-available', input: {}, output: plan }],
  metadata: { finishedAt: '2026-12-15T11:50:00Z', durationMs: 30_000 }
} as unknown as AiAssistantMessage;

const aprobacion = {
  id: 'u2',
  role: 'user',
  parts: [{ type: 'text', text: TEXTO_DE_APROBACION }],
  metadata: { plan: { action: 'implement_course_plan', payload: plan } }
} as unknown as AiAssistantMessage;

const construccion = {
  id: 'a2',
  role: 'assistant',
  parts: [
    { type: 'step-start' },
    { type: 'tool-read_source', toolCallId: 'c-1', state: 'output-available', input: {}, output: { content: '' } },
    { type: 'tool-write_lesson', toolCallId: 'c-2', state: 'output-available', input: {}, output: { success: true } },
    { type: 'text', text: 'Listo, escribí la primera lección.' }
  ],
  metadata: { finishedAt: '2026-12-15T11:52:00Z', durationMs: 5_000 }
} as unknown as AiAssistantMessage;

function dibujar(message: AiAssistantMessage, messages: AiAssistantMessage[]) {
  return render(MessageBubble, {
    props: {
      message,
      messages,
      courseId: 'curso-1',
      isStreaming: false,
      isLast: messages.at(-1) === message,
      latestPlanId: 'call-1',
      onOpenPlan: () => {},
      onSubmitTemplateAnswers: () => {},
      onSkipTemplateForm: () => {},
      onSubmitDiscoveryAnswers: () => {},
      onSkipDiscoveryForm: () => {},
      onMentionClick: () => {}
    } as ComponentProps<typeof MessageBubble>
  });
}

describe('el resumen de la línea del agente', () => {
  it('una respuesta que dejó el plan sin aprobar lo dice', () => {
    dibujar(conPlan, [pedido, conPlan]);

    expect(screen.getByTestId('agent-receipt')).toHaveAttribute('data-cierre', 'POR_APROBAR');
    expect(screen.getByText(decir('ai_assistant.activity.plan_to_approve'))).toBeInTheDocument();
  });

  it('con el plan ya aprobado, deja de decirlo', () => {
    dibujar(conPlan, [pedido, conPlan, aprobacion, construccion]);

    expect(screen.queryByText(decir('ai_assistant.activity.plan_to_approve'))).toBeNull();
  });

  it('con pasos: «Listo», cuántos y cuánto tardó; los puntos se leen como consultas y cambios', () => {
    dibujar(construccion, [pedido, conPlan, aprobacion, construccion]);

    const frase = [
      decir('ai_assistant.activity.done'),
      decir('ai_assistant.activity.steps', { count: 2 }),
      decir('ai_assistant.activity.duration_seconds', { seconds: 5 })
    ].join(' · ');

    expect(screen.getByText(frase)).toBeInTheDocument();
    expect(screen.getByTestId('agent-step-dots')).toHaveAttribute(
      'aria-label',
      `${decir('ai_assistant.activity.steps', { count: 2 })}: ${decir('ai_assistant.activity.lookups', { count: 1 })} · ${decir('ai_assistant.activity.changes', { count: 1 })}`
    );
  });
});

describe('la hora de cada mensaje', () => {
  it('la de la docente es la que selló al mandarlo', () => {
    dibujar(pedido, [pedido]);

    expect(screen.getByTestId('message-time')).toHaveAttribute('datetime', '2026-12-15T11:49:00Z');
  });

  it('la del agente es la que selló el servidor al terminar', () => {
    dibujar(construccion, [pedido, conPlan, aprobacion, construccion]);

    expect(screen.getByTestId('message-time')).toHaveAttribute('datetime', '2026-12-15T11:52:00Z');
  });

  it('un mensaje viejo, sin sello, no inventa una hora', () => {
    const viejo = { ...pedido, metadata: undefined } as AiAssistantMessage;

    dibujar(viejo, [viejo]);

    expect(screen.queryByTestId('message-time')).toBeNull();
  });
});
