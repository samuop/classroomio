<script lang="ts">
  import type { PoseDeLaMarca } from '$features/ai-assistant/utils/agent-moment';

  /**
   * La marca del agente: una cuna hecha a medida y la luz que entra justo.
   *
   * Es la misma del agente de la plataforma de RRHH, para que quien usa las dos
   * reconozca al mismo agente. Va pintada con el color de la empresa
   * (`--primary`), no con uno propio: cada empresa ve su agente en su color.
   *
   * La forma se transforma para decir qué hace, sin agregarle nada: la cuna
   * respira mientras piensa, se aplana y la luz la recorre cuando consulta, la
   * luz salta al borde y vuelve cuando cambia algo, plana y con la luz
   * escribiendo el renglón cuando redacta, se da vuelta en loma cuando te
   * espera, la luz cae y encaja al terminar (una vez) y queda torcida con la luz
   * apagada si no pudo. `saluda`, una vez, cuando te recibe sin conversación.
   *
   * Hasta 18 px es otro dibujo, más simple y con el trazo más grueso, y no se
   * mueve. Quieta con movimiento reducido: cada momento queda en su pose.
   */
  interface Props {
    /** El lado, en píxeles. */
    size?: number;
    pose?: PoseDeLaMarca;
    /** Si la marca es lo único que dice algo (sin texto al lado), cómo se lee. Sin esto es un adorno. */
    label?: string;
    /** En blanco, para ir sobre un fondo del color de la empresa. */
    onColor?: boolean;
    class?: string;
  }

  let { size = 30, pose = 'reposo', label, onColor = false, class: className = '' }: Props = $props();

  const TAM_CHICO = 18;
  const TAM_MEDIO = 26;

  const chico = $derived(size <= TAM_CHICO);
  // El trazo, en la grilla de 32: más grueso en chico. La cuna lo lleva en
  // píxeles de pantalla (non-scaling-stroke): al aplanarse no desaparece.
  const grosor = $derived(chico ? 2.8 : size <= TAM_MEDIO ? 2.3 : 2);
</script>

<span
  class="agent-mark {className}"
  style="width: {size}px; height: {size}px; --grosor: {((size * grosor) / 32).toFixed(2)}px"
  data-pose={chico ? 'reposo' : pose}
  data-on-color={onColor || undefined}
  data-testid="agent-mark"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <svg viewBox="0 0 32 32" width={size} height={size} focusable="false">
    {#if chico}
      <path class="tz" stroke-width={grosor} d="M3.5 11.5h5.2v4a7.3 7.3 0 0 0 14.6 0v-4h5.2" />
      <circle class="rl" cx="16" cy="15" r="4.2" />
    {:else}
      <path class="tz cuna pose" d="M4 12.2h5.4v3.6a6.6 6.6 0 0 0 13.2 0v-3.6H28" />
      <path class="tz tinta" stroke-width={grosor} d="M6 12.2h20" />
      <g class="luz pose">
        <circle class="rl" cx="16" cy="15.6" r="3.7" />
      </g>
    {/if}
  </svg>
</span>

<style>
  .agent-mark {
    /* El trazo, en el color de la empresa; la luz, un poco más honda. */
    --trazo: var(--primary);
    --luz: color-mix(in srgb, var(--primary) 78%, black);
    --curva: cubic-bezier(0.4, 0, 0.2, 1);
    display: inline-block;
    flex-shrink: 0;
  }

  :global(.dark) .agent-mark {
    --trazo: color-mix(in srgb, var(--primary) 70%, white);
    --luz: color-mix(in srgb, var(--primary) 15%, white);
  }

  .agent-mark[data-on-color] {
    --trazo: white;
    --luz: white;
  }

  svg {
    display: block;
    overflow: visible;
  }

  /* Cada pieza se transforma alrededor de su centro; la cuna, alrededor de su borde (el renglón). */
  svg :global(*) {
    transform-box: fill-box;
    transform-origin: center;
  }

  .tz {
    fill: none;
    stroke: var(--trazo);
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .rl {
    fill: var(--luz);
  }

  .cuna {
    vector-effect: non-scaling-stroke;
    stroke-width: var(--grosor);
    transform-box: view-box;
    transform-origin: 16px 12.2px;
  }

  .tinta {
    opacity: 0;
  }

  .pose {
    transition:
      transform 0.45s var(--curva),
      opacity 0.25s var(--curva);
  }

  [data-pose='pensando'] .cuna {
    animation: respira 1.6s ease-in-out infinite;
  }
  [data-pose='pensando'] .rl {
    animation: sube 1.6s ease-in-out infinite;
  }

  [data-pose='consultando'] .cuna {
    transform: scale(1, 0.001);
  }
  [data-pose='consultando'] .luz {
    transform: translateY(-8.1px);
  }
  [data-pose='consultando'] .rl {
    animation: rueda 1.8s ease-in-out infinite;
  }

  [data-pose='cambiando'] .rl {
    animation: pasa 1.8s var(--curva) infinite;
  }

  [data-pose='redactando'] .cuna {
    transform: scale(1, 0.001);
    opacity: 0.4;
  }
  [data-pose='redactando'] .tinta {
    opacity: 1;
    stroke-dasharray: 20;
    animation: tinta 1.8s linear infinite;
  }
  [data-pose='redactando'] .luz {
    transform: translateY(-8.1px);
  }
  [data-pose='redactando'] .rl {
    animation: escribe 1.8s linear infinite;
  }

  [data-pose='espera'] .cuna {
    transform: scale(1, -0.4);
  }
  [data-pose='espera'] .luz {
    transform: translateY(-11.8px);
  }
  [data-pose='espera'] .rl {
    animation: late 1.8s ease-in-out infinite;
  }

  /* Terminó: la luz cae y encaja, una sola vez. */
  [data-pose='termino'] .rl {
    animation: cae 0.7s cubic-bezier(0.5, 0, 0.8, 0.5) both;
  }

  [data-pose='fallo'] .cuna {
    transform: rotate(10deg);
  }
  [data-pose='fallo'] .luz {
    transform: translate(9.6px, -5.4px);
  }
  [data-pose='fallo'] .rl {
    fill: transparent;
    stroke: var(--trazo);
    stroke-width: 1.5;
    stroke-dasharray: 1.5 2.6;
    stroke-linecap: round;
  }

  /* Saluda: una vez, con un respiro para que el panel termine de entrar. */
  [data-pose='saluda'] .rl {
    animation: saluda-luz 1.9s var(--curva) 0.3s both;
  }
  [data-pose='saluda'] .cuna {
    animation: saluda-cuna 1.9s var(--curva) 0.3s both;
  }

  /* Al final y con el atributo dos veces, para ganarles a las de arriba. */
  @media (prefers-reduced-motion: reduce) {
    .agent-mark[data-pose][data-pose] :global(*) {
      animation: none;
      transition: none;
    }
  }

  @keyframes respira {
    0%,
    100% {
      transform: scaleY(1);
    }
    50% {
      transform: scaleY(0.76);
    }
  }
  @keyframes sube {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-2.4px);
    }
  }
  @keyframes rueda {
    0%,
    100% {
      transform: translateX(-7.5px);
    }
    50% {
      transform: translateX(7.5px);
    }
  }
  @keyframes pasa {
    0%,
    12%,
    100% {
      transform: translate(0, 0);
    }
    30% {
      transform: translate(4.6px, -11px);
    }
    45%,
    62% {
      transform: translate(9.4px, -8.1px);
    }
    80% {
      transform: translate(4.6px, -11px);
    }
  }
  @keyframes tinta {
    0% {
      stroke-dashoffset: 20;
    }
    80%,
    100% {
      stroke-dashoffset: 0;
    }
  }
  @keyframes escribe {
    0% {
      transform: translateX(-10px);
    }
    80%,
    100% {
      transform: translateX(10px);
    }
  }
  @keyframes late {
    0%,
    100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.24);
    }
  }
  @keyframes cae {
    0% {
      transform: translateY(-9px);
    }
    58% {
      transform: translateY(0);
    }
    79% {
      transform: translateY(-1.6px);
    }
    100% {
      transform: translateY(0);
    }
  }
  /* La luz toma impulso, salta de la cuna, arriba se balancea como una mano que saluda, y vuelve a encajar. */
  @keyframes saluda-luz {
    0% {
      transform: translate(0, 0) scale(1, 1);
    }
    12% {
      transform: translate(0, 0.8px) scale(1.16, 0.84);
    }
    28% {
      transform: translate(0, -12px) scale(0.9, 1.1);
    }
    36% {
      transform: translate(0, -12.5px) scale(1, 1);
    }
    46% {
      transform: translate(-3.2px, -12px) scale(1, 1);
    }
    56% {
      transform: translate(3.2px, -12px) scale(1, 1);
    }
    65% {
      transform: translate(-2px, -12px) scale(1, 1);
    }
    73% {
      transform: translate(0, -12.5px) scale(1, 1);
    }
    86% {
      transform: translate(0, 0.6px) scale(1.14, 0.86);
    }
    93% {
      transform: translate(0, -1px) scale(0.97, 1.03);
    }
    100% {
      transform: translate(0, 0) scale(1, 1);
    }
  }
  @keyframes saluda-cuna {
    0%,
    28%,
    100% {
      transform: rotate(0deg) scale(1, 1);
    }
    12% {
      transform: rotate(0deg) scale(1.04, 0.86);
    }
    46% {
      transform: rotate(-7deg) scale(1, 1);
    }
    56% {
      transform: rotate(7deg) scale(1, 1);
    }
    65% {
      transform: rotate(-4deg) scale(1, 1);
    }
    73% {
      transform: rotate(0deg) scale(1, 1);
    }
    86% {
      transform: rotate(0deg) scale(1.06, 0.8);
    }
  }
</style>
