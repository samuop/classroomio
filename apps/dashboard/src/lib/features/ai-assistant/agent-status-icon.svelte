<script lang="ts">
  import type { IconoDelEstado } from '$features/ai-assistant/utils/agent-moment';

  /**
   * Los íconos del agente: uno por cada cosa que hace. Son los mismos del agente
   * de la plataforma de RRHH, en el color de la empresa.
   *
   * La grilla de 32, el trazo de 2, la luz y el anillo de rayitas. El anillo dice
   * si el agente trabaja (gira), si le toca a la docente (quieto) o si terminó
   * (cerrado); el dibujo de adentro, en qué.
   *
   * - Mientras trabaja: pensando (tres puntos en ola), consultando (la lupa que
   *   busca), cambiando (la luz viaja del hueco a su lugar nuevo), redactando (el
   *   lápiz escribe un renglón) y escribiendo la respuesta (un renglón crece en el
   *   globo).
   * - Le toca a la docente: le pregunta (el signo, con el punto que late) y
   *   espera que apruebe o confirme (una casilla donde el tilde se insinúa).
   * - Terminó: listo (el tilde se dibuja), cortado (dos barras, en ámbar) y
   *   falló (el signo, en rojo). Estos tres se mueven una vez, al aparecer.
   *
   * Hasta 18 px van sin anillo y con el dibujo más grande: a ese tamaño las
   * rayitas son ruido. Es un dibujo: lo que pasa lo dice la frase de al lado.
   */
  interface Props {
    icono: IconoDelEstado;
    size?: number;
  }

  let { icono, size = 28 }: Props = $props();

  const TAM_CHICO = 18;
</script>

<span
  class="agent-status-icon"
  style="width: {size}px; height: {size}px"
  data-icono={icono}
  data-chico={size <= TAM_CHICO || undefined}
  data-testid="agent-status-icon"
  aria-hidden="true"
>
  <svg viewBox="0 0 32 32" width={size} height={size} focusable="false">
    <circle class="anillo" cx="16" cy="16" r="13.5" />
    <!-- Con su clave: al cambiar de ícono el dibujo se monta de nuevo, y lo que se mueve una vez, se mueve. -->
    {#key icono}
      <g class="glifo">
        {#if icono === 'pensando'}
          <circle class="rl p p1" cx="10.4" cy="16" r="1.9" />
          <circle class="rl p p2" cx="16" cy="16" r="1.9" />
          <circle class="rl p p3" cx="21.6" cy="16" r="1.9" />
        {:else if icono === 'consultando'}
          <g class="lupa">
            <circle class="hueco" cx="14.6" cy="14.6" r="5.6" />
            <path class="tz" d="M18.8 18.8 23 23" />
            <circle class="rl" cx="14.6" cy="14.6" r="2" />
          </g>
        {:else if icono === 'cambiando'}
          <path class="tz camino" d="M12.5 19.5 19.7 12.3" />
          <circle class="hueco" cx="10.5" cy="21.5" r="2.6" />
          <circle class="rl viaja" cx="21.6" cy="10.4" r="3" />
        {:else if icono === 'redactando'}
          <path class="tz" d="M7.2 16.6h4.6" />
          <path class="tz renglon" d="M7.2 22h9.4" />
          <g class="lapiz">
            <path class="hueco" d="M17.09 17.13 21.68 10.57 24.8 12.75 20.21 19.31Z" />
            <path class="punta" d="M17.09 17.13 20.21 19.31 16.7 21Z" />
          </g>
        {:else if icono === 'escribiendo'}
          <path
            class="hueco"
            d="M11 8.6h10a3 3 0 0 1 3 3v5.8a3 3 0 0 1-3 3h-5.3l-4 3.4v-3.4H11a3 3 0 0 1-3-3v-5.8a3 3 0 0 1 3-3z"
          />
          <path class="tz renglon" d="M11.7 14.5h8.6" />
          <circle class="rl cursor" cx="20.3" cy="14.5" r="1.7" />
        {:else if icono === 'pregunta'}
          <path class="tz" d="M12.2 11.5a3.9 3.9 0 0 1 7.6 1.3c0 2.6-3.9 3.9-3.9 3.9" />
          <circle class="rl punto" cx="15.9" cy="21.8" r="1.6" />
        {:else if icono === 'confirmar'}
          <rect class="hueco" x="9.5" y="9.5" width="13" height="13" rx="3.4" />
          <path class="fantasma" d="m12.6 16.3 2.4 2.4 4.5-5" />
          <path class="tz tilde" d="m12.6 16.3 2.4 2.4 4.5-5" />
        {:else if icono === 'listo'}
          <path class="tz tilde" d="m11.4 16.4 3.2 3.2 6-6.6" />
        {:else if icono === 'cortado'}
          <path class="tz barra" d="M13 11.4v9.2" />
          <path class="tz barra" d="M19 11.4v9.2" />
        {:else}
          <path class="tz" d="M16 10v7.6" />
          <circle class="rl" cx="16" cy="21.9" r="1.6" />
        {/if}
      </g>
    {/key}
  </svg>
</span>

<style>
  .agent-status-icon {
    --trazo: var(--primary);
    --luz: color-mix(in srgb, var(--primary) 78%, black);
    --suave: color-mix(in srgb, var(--primary) 34%, transparent);
    --fondo: var(--background);
    --ambar: #d97706;
    --rojo: #dc2626;
    --curva: cubic-bezier(0.4, 0, 0.2, 1);
    display: block;
    flex-shrink: 0;
  }

  :global(.dark) .agent-status-icon {
    --trazo: color-mix(in srgb, var(--primary) 70%, white);
    --luz: color-mix(in srgb, var(--primary) 15%, white);
    --suave: color-mix(in srgb, var(--primary) 42%, transparent);
  }

  svg {
    display: block;
    overflow: visible;
  }

  .anillo {
    fill: none;
    stroke: var(--trazo);
    stroke-width: 1.6;
    /* El anillo en diez rayitas (su contorno mide 84,82). */
    stroke-dasharray: 3 5.482;
    transform-origin: 16px 16px;
    transition:
      stroke 0.25s var(--curva),
      stroke-dasharray 0.4s var(--curva);
  }

  .tz {
    fill: none;
    stroke: var(--trazo);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .rl {
    fill: var(--luz);
  }
  .hueco {
    fill: var(--fondo);
    stroke: var(--trazo);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .fantasma {
    fill: none;
    stroke: var(--suave);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .punta {
    fill: var(--luz);
    stroke: var(--trazo);
    stroke-width: 2;
    stroke-linejoin: round;
  }

  /* Cada trazo se mueve alrededor de su propio centro. */
  .glifo :global(*) {
    transform-box: fill-box;
    transform-origin: center;
  }

  /* Chico: sin anillo y con el dibujo más grande. */
  [data-chico] .anillo {
    display: none;
  }
  [data-chico] .glifo {
    transform: scale(1.6);
    transform-origin: 16px 16px;
  }

  /* El anillo: gira si el agente trabaja; quieto si le toca a la docente; cerrado si terminó. */
  [data-icono='pensando'] .anillo {
    stroke: var(--suave);
    animation: gira 7s linear infinite;
  }
  [data-icono='consultando'] .anillo,
  [data-icono='cambiando'] .anillo,
  [data-icono='redactando'] .anillo,
  [data-icono='escribiendo'] .anillo {
    animation: gira 2.4s linear infinite;
  }
  [data-icono='listo'] .anillo {
    stroke-dasharray: 8.482 0;
  }
  [data-icono='cortado'] .anillo {
    stroke: var(--ambar);
  }
  [data-icono='fallo'] .anillo {
    stroke: var(--rojo);
    stroke-dasharray: 8.482 0;
  }

  [data-icono='pensando'] .p {
    animation: ola 1.2s ease-in-out infinite;
  }
  [data-icono='pensando'] .p2 {
    animation-delay: 0.15s;
  }
  [data-icono='pensando'] .p3 {
    animation-delay: 0.3s;
  }
  [data-icono='consultando'] .lupa {
    animation: busca 1.8s ease-in-out infinite;
  }
  [data-icono='cambiando'] .viaja {
    animation: viaja 1.5s var(--curva) infinite;
  }
  [data-icono='cambiando'] .camino {
    --largo: 10.5;
    stroke-dasharray: var(--largo);
    animation: traza-y-espera 1.5s var(--curva) infinite;
  }
  [data-icono='redactando'] .renglon {
    --largo: 9.5;
    stroke-dasharray: var(--largo);
    animation: traza-y-espera 1.6s var(--curva) infinite;
  }
  [data-icono='redactando'] .lapiz {
    --desde: -9.4px;
    animation: avanza 1.6s var(--curva) infinite;
  }
  [data-icono='escribiendo'] .renglon {
    --largo: 9;
    stroke-dasharray: var(--largo);
    animation: traza-y-espera 1.3s ease-out infinite;
  }
  [data-icono='escribiendo'] .cursor {
    --desde: -8.6px;
    animation: avanza 1.3s ease-out infinite;
  }
  [data-icono='pregunta'] .punto {
    animation: salta 1.4s ease-in-out infinite;
  }
  /* Quieto se ve el tilde insinuado (el fantasma); el de verdad se dibuja y se borra. */
  [data-icono='confirmar'] .tilde {
    --largo: 11;
    stroke-dasharray: var(--largo);
    stroke-dashoffset: var(--largo);
    animation: insinua 2.4s ease-in-out infinite;
  }
  /* Listo, cortado y falló: una sola vez, al aparecer. */
  [data-icono='listo'] .tilde {
    stroke-width: 2.4;
    --largo: 14.5;
    stroke-dasharray: var(--largo);
    animation: traza 0.4s var(--curva) 0.1s both;
  }
  [data-icono='cortado'] .tz {
    stroke: var(--ambar);
    stroke-width: 2.6;
  }
  [data-icono='cortado'] .barra {
    animation: asoma 0.3s var(--curva) both;
  }
  [data-icono='fallo'] .tz {
    stroke: var(--rojo);
    stroke-width: 2.6;
  }
  [data-icono='fallo'] .rl {
    fill: var(--rojo);
  }
  /* Chico no se sacude: el dibujo ya tiene su transformación. */
  [data-icono='fallo']:not([data-chico]) .glifo {
    animation: sacude 0.4s ease-in-out both;
  }

  /* Al final y con el atributo dos veces, para ganarles a las de arriba. */
  @media (prefers-reduced-motion: reduce) {
    [data-icono][data-icono] .anillo,
    [data-icono][data-icono] .glifo,
    [data-icono][data-icono] .glifo :global(*) {
      animation: none;
      transition: none;
    }
  }

  @keyframes gira {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes ola {
    0%,
    60%,
    100% {
      transform: translateY(0);
      opacity: 0.45;
    }
    30% {
      transform: translateY(-2.6px);
      opacity: 1;
    }
  }
  @keyframes busca {
    0%,
    100% {
      transform: translate(-1.6px, -1.2px);
    }
    25% {
      transform: translate(1.6px, -1.2px);
    }
    50% {
      transform: translate(1.6px, 1.6px);
    }
    75% {
      transform: translate(-1.6px, 1.6px);
    }
  }
  @keyframes viaja {
    0% {
      transform: translate(-11.1px, 11.1px) scale(0.6);
      opacity: 0;
    }
    14% {
      opacity: 1;
    }
    70%,
    100% {
      transform: none;
      opacity: 1;
    }
  }
  @keyframes traza-y-espera {
    0% {
      stroke-dashoffset: var(--largo);
    }
    70%,
    100% {
      stroke-dashoffset: 0;
    }
  }
  @keyframes avanza {
    0% {
      transform: translateX(var(--desde));
    }
    70%,
    100% {
      transform: none;
    }
  }
  @keyframes salta {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-1.7px);
    }
  }
  @keyframes insinua {
    0% {
      stroke-dashoffset: var(--largo);
      opacity: 1;
    }
    45%,
    72% {
      stroke-dashoffset: 0;
      opacity: 1;
    }
    100% {
      stroke-dashoffset: 0;
      opacity: 0;
    }
  }
  @keyframes traza {
    from {
      stroke-dashoffset: var(--largo);
    }
  }
  @keyframes asoma {
    from {
      transform: scaleY(0.3);
      opacity: 0;
    }
  }
  @keyframes sacude {
    0%,
    100% {
      transform: none;
    }
    25% {
      transform: translateX(-1.6px);
    }
    50% {
      transform: translateX(1.6px);
    }
    75% {
      transform: translateX(-1px);
    }
  }
</style>
