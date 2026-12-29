import { fireEvent, render, screen } from '@testing-library/svelte';
import type { ComponentProps } from 'svelte';
import { get } from 'svelte/store';

import MessageBubble from './message-bubble.svelte';
import { t } from '$lib/utils/functions/translations';
import type { AiAssistantMessage } from './utils/types';

/**
 * Cómo se dibujan los gestos del docente y la tarjeta del plan.
 *
 * ── Qué se fija ──────────────────────────────────────────────────────────────
 *
 * 1. «Aprobar y construir» y «Continuar» viajan como mensajes con un texto fijo
 *    para el modelo. Ese texto no es lo que la docente dijo: se dibuja como una
 *    ficha, también en conversaciones viejas con el texto en inglés.
 * 2. La tarjeta del plan dice «Aprobado» sólo si la aprobación tuvo respuesta
 *    (o está en vuelo). Medido: una aprobación que falló dejaba el plan
 *    «Aprobado» sin construir nada y sin el botón de aprobar.
 *
 * Datos inventados.
 */

const texto = (clave: string) => get(t)(clave);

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
  parts: [{ type: 'text', text: 'Armá un curso de caja para sucursales' }]
};

const conPlan = {
  id: 'a1',
  role: 'assistant',
  parts: [{ type: 'tool-generate_course_plan', toolCallId: 'call-1', state: 'output-available', input: {}, output: plan }]
} as unknown as AiAssistantMessage;

const aprobacion = (texto: string): AiAssistantMessage =>
  ({
    id: 'u2',
    role: 'user',
    parts: [{ type: 'text', text: texto }],
    metadata: { plan: { action: 'implement_course_plan', payload: plan } }
  }) as AiAssistantMessage;

const respuesta = {
  id: 'a2',
  role: 'assistant',
  parts: [{ type: 'step-start' }, { type: 'text', text: 'Arranco por la primera sección.' }]
} as unknown as AiAssistantMessage;

function dibujar(message: AiAssistantMessage, messages: AiAssistantMessage[], cambios: Record<string, unknown> = {}) {
  return render(MessageBubble, {
    props: {
      message,
      messages,
      courseId: 'curso-1',
      isStreaming: false,
      latestPlanId: 'call-1',
      onOpenPlan: () => {},
      onSubmitTemplateAnswers: () => {},
      onSkipTemplateForm: () => {},
      onSubmitDiscoveryAnswers: () => {},
      onSkipDiscoveryForm: () => {},
      onMentionClick: () => {},
      ...cambios
    } as ComponentProps<typeof MessageBubble>
  });
}

describe('los gestos del docente se ven como fichas', () => {
  it('la aprobación: «Plan aprobado — construyendo», no el texto que viaja al modelo', () => {
    const mensaje = aprobacion('Construí el curso según el plan aprobado.');
    const { container } = dibujar(mensaje, [pedido, conPlan, mensaje]);

    expect(screen.getByText(texto('ai_assistant.control_message.plan_approved'))).toBeInTheDocument();
    expect(container.textContent).not.toContain('Construí el curso según el plan aprobado.');
  });

  it('también la de una conversación vieja, en inglés', () => {
    const mensaje = aprobacion('Implement this plan.');
    const { container } = dibujar(mensaje, [pedido, conPlan, mensaje]);

    expect(container.querySelector('[data-control="aprobacion"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Implement this plan.');
  });

  it('la continuación, nueva y vieja', () => {
    for (const escrito of [
      'Seguí construyendo el plan desde donde quedó.',
      'Continue implementing the plan from where you left off.'
    ]) {
      const mensaje: AiAssistantMessage = { id: `c-${escrito.length}`, role: 'user', parts: [{ type: 'text', text: escrito }] };
      const { container, unmount } = dibujar(mensaje, [mensaje]);

      expect(screen.getByText(texto('ai_assistant.control_message.continue_build'))).toBeInTheDocument();
      expect(container.textContent).not.toContain(escrito);
      unmount();
    }
  });

  it('lo que escribió la docente sigue siendo una burbuja con su texto', () => {
    const { container } = dibujar(pedido, [pedido]);

    expect(container.textContent).toContain('Armá un curso de caja para sucursales');
    expect(container.querySelector('[data-control]')).toBeNull();
  });
});

/**
 * Producción, 2026-12-18: pidieron diez preguntas, el asistente reescribió cinco
 * lecciones ya corregidas y contestó sólo lo de las preguntas. El servidor manda
 * las que no contó en `unreportedRewrites`.
 */
describe('las lecciones que reescribió y el mensaje no cuenta', () => {
  const callada = (metadata: Record<string, unknown>) =>
    ({
      id: 'a4',
      role: 'assistant',
      parts: [{ type: 'step-start' }, { type: 'text', text: 'Agregué las 10 preguntas al cuestionario.' }],
      metadata
    }) as unknown as AiAssistantMessage;

  it('se dicen, una por una, con cómo volver atrás', async () => {
    const mensaje = callada({
      unreportedRewrites: [
        { id: 'leccion-1', title: 'Abrir la caja' },
        { id: 'leccion-2', title: 'Cerrar la caja' }
      ]
    });
    const ir = vi.fn();

    dibujar(mensaje, [pedido, mensaje], { onMentionClick: ir });

    const aviso = screen.getByRole('note');

    expect(aviso).toHaveTextContent('También se reescribieron enteras 2 lecciones que ya tenían contenido');
    expect(aviso).toHaveTextContent('la versión anterior está en el historial de la lección');

    await fireEvent.click(screen.getByRole('button', { name: 'Cerrar la caja' }));
    expect(ir).toHaveBeenCalledWith(expect.stringContaining('leccion-2'));
  });

  it('una sola, en singular', () => {
    const mensaje = callada({ unreportedRewrites: [{ id: 'leccion-1', title: 'Abrir la caja' }] });

    dibujar(mensaje, [pedido, mensaje]);

    expect(screen.getByRole('note')).toHaveTextContent('También se reescribió entera una lección que ya tenía contenido');
  });

  it('si no hay ninguna, o llega algo que no es una lista, no se dibuja nada', () => {
    const sinNada = callada({ unreportedRewrites: [] });
    const roto = callada({ unreportedRewrites: 'Abrir la caja' });

    dibujar(sinNada, [pedido, sinNada]);
    dibujar(roto, [pedido, roto]);

    expect(screen.queryByRole('note')).toBeNull();
  });
});

/**
 * Medido (2026-11): «se actualizaron las preguntas del cuestionario» en una
 * ronda que no tocó ninguna pregunta. El servidor manda la diferencia en
 * `unverifiedClaims` y la burbuja la muestra al lado del texto.
 */
describe('lo que el mensaje dice haber cambiado y no cambió', () => {
  const conAfirmaciones = (metadata: Record<string, unknown>) =>
    ({
      id: 'a3',
      role: 'assistant',
      parts: [{ type: 'step-start' }, { type: 'text', text: 'Listo, se actualizaron las preguntas del cuestionario.' }],
      metadata
    }) as unknown as AiAssistantMessage;

  it('se ve como advertencia, con la pieza nombrada y lo de las preguntas', () => {
    const mensaje = conAfirmaciones({
      roundChanges: ['Editó «Controlar precios»'],
      unverifiedClaims: { pieces: ['Cuestionario de precios'], questions: true }
    });

    dibujar(mensaje, [pedido, mensaje]);

    expect(screen.getByRole('note')).toHaveTextContent(texto('ai_assistant.unverified_claims.title'));
    expect(screen.getByText(get(t)('ai_assistant.unverified_claims.piece', { title: 'Cuestionario de precios' }))).toBeInTheDocument();
    expect(screen.getByText(texto('ai_assistant.unverified_claims.questions'))).toBeInTheDocument();
    // Hubo cambios: no dice que no cambió nada.
    expect(screen.queryByText(texto('ai_assistant.unverified_claims.nothing_changed'))).toBeNull();
  });

  it('si la ronda no cambió nada, lo dice', () => {
    const mensaje = conAfirmaciones({ unverifiedClaims: { pieces: [], questions: true } });

    dibujar(mensaje, [pedido, mensaje]);

    expect(screen.getByText(texto('ai_assistant.unverified_claims.nothing_changed'))).toBeInTheDocument();
  });

  /**
   * La lista de lo que cambió y la de preguntas a revisar son control interno:
   * quedan en la metadata del mensaje y en la auditoría, no en el chat.
   */
  it('lo que el servidor registró de la ronda no se dibuja en el chat', () => {
    const mensaje = conAfirmaciones({
      roundChanges: ['Editó «Controlar precios»', 'Editó «Recibir mercadería» (5 veces)'],
      questionsToReview: [{ exercise: 'Examen final', question: '¿Cada cuánto se cuenta la caja?' }]
    });
    const { container } = dibujar(mensaje, [pedido, mensaje]);

    expect(container.textContent).toContain('Listo, se actualizaron las preguntas del cuestionario.');
    expect(container.textContent).not.toContain('Editó «Controlar precios»');
    expect(container.textContent).not.toContain('Recibir mercadería');
    expect(container.textContent).not.toContain('¿Cada cuánto se cuenta la caja?');
    expect(screen.queryByText(texto('course.navItem.lessons.build_report.round_changes'))).toBeNull();
  });

  it('sin diferencias, no hay advertencia', () => {
    const mensaje = conAfirmaciones({ roundChanges: ['Cambió las preguntas de «Cuestionario de precios»'] });

    dibujar(mensaje, [pedido, mensaje]);

    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('la tarjeta del plan dice «Aprobado» sólo con una aprobación que tuvo respuesta', () => {
  const aprobado = () => screen.queryByText(texto('ai_assistant.plan_screen.approved'));
  const propuesto = () => screen.queryByText(texto('ai_assistant.plan_screen.proposed'));

  it('con respuesta del asistente: aprobado', () => {
    dibujar(conPlan, [pedido, conPlan, aprobacion('x'), respuesta]);

    expect(aprobado()).toBeInTheDocument();
  });

  it('una aprobación que falló —sin respuesta, nada en vuelo— vuelve a «Propuesto»', () => {
    dibujar(conPlan, [pedido, conPlan, aprobacion('x')]);

    expect(aprobado()).toBeNull();
    expect(propuesto()).toBeInTheDocument();
  });

  it('en vuelo, ya dice «Aprobado»', () => {
    dibujar(conPlan, [pedido, conPlan, aprobacion('x')], { isStreaming: true });

    expect(aprobado()).toBeInTheDocument();
  });

  it('con todos los campos opcionales puestos, se dibuja igual', () => {
    const mensajes = [pedido, conPlan, aprobacion('x'), respuesta];

    dibujar(conPlan, mensajes, {
      isLast: false,
      startedAt: Date.now(),
      nombrar: (id: string) => (id === 'doc-1' ? 'Manual de caja.pdf' : undefined),
      onOpenLatestPlan: () => {},
      onRetryStep: () => {},
      mentionTargets: [{ id: 'l1', title: 'Arqueo', type: 'lesson' }],
      onUseImageInLesson: () => {},
      esFuenteDelCurso: () => true
    });

    expect(aprobado()).toBeInTheDocument();
  });
});

/**
 * Un cambio que toca notas y quedó propuesto (ver `cambio-con-entregas-card.svelte`)
 * se ve como su tarjeta, con los botones: no como un paso más del trabajo.
 */
describe('un cambio propuesto sobre un ejercicio con entregas', () => {
  it('se dibuja como la tarjeta de aprobación', () => {
    const propuesta = {
      id: 'a3',
      role: 'assistant',
      parts: [
        {
          type: 'tool-write_questions',
          toolCallId: 'call-9',
          state: 'output-available',
          input: {},
          output: {
            status: 'needs_teacher_approval',
            proposalId: '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b',
            exerciseTitle: 'Examen final',
            impact: { tipo: 'agregar', entregas: 50, maximoAntes: 12, maximoDespues: 25, promedioAntes: 87, promedioDespues: 42 }
          }
        },
        { type: 'text', text: 'Te propongo sumar el bloque del módulo 3.' }
      ]
    } as unknown as AiAssistantMessage;

    dibujar(propuesta, [pedido, propuesta]);

    expect(screen.getByRole('group', { name: texto('ai_assistant.graded_change.title') })).toBeInTheDocument();
  });
});
