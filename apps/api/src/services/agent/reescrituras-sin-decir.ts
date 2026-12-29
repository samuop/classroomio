/**
 * Las lecciones que la ronda REESCRIBIÓ y que el mensaje no cuenta.
 *
 * ── Por qué ──────────────────────────────────────────────────────────────────
 *
 * Producción, 2026-12-18: una docente pidió diez preguntas para el cuestionario.
 * El asistente reescribió enteras las cinco lecciones que ella ya había
 * corregido, y contestó «Agregué las 10 preguntas». Es lo contrario de lo que
 * mide `afirmaciones-sin-cambio.ts` —decir algo que no pasó— y es peor: nadie
 * busca un cambio que no le contaron.
 *
 * Al modelo se le pide que lo diga (`avisoDeReemplazo`, en `chat-tools.ts`). Esto
 * es para cuando igual no lo dice: el panel lo muestra debajo del mensaje. No es
 * la lista de cambios de la ronda —ésa se sacó del chat a propósito—: aparece
 * sólo si hay una reescritura callada.
 *
 * ── Qué cuenta como decirlo ──────────────────────────────────────────────────
 *
 * - Nombrar la lección como algo cuyo texto cambió: «Reescribí @[A]», «Adapté los
 *   ejemplos de @[A]», «@[A] quedó actualizada».
 * - Una lista debajo de una frase así: «Reescribí estas lecciones:» y un renglón
 *   por cada una.
 * - Decir que fueron las lecciones, en general: «reescribí las cinco lecciones».
 *
 * No alcanza con nombrarla por otra cosa: «agregué dos preguntas sobre @[A]»,
 * «¿seguimos con @[A]?», «no reescribí @[A]».
 *
 * Ante la duda, avisa: un aviso de más repite algo cierto; uno de menos esconde
 * que se pisó el trabajo de alguien.
 *
 * Pura: el texto y los cambios entran por parámetro.
 */
import {
  esPregunta,
  frases,
  MARCA_DE_ENLACE,
  negado,
  normalizar,
  PALABRAS_DE_PREGUNTAS,
  SEPARADOR,
  VERBO_DE_CAMBIO
} from '@api/services/agent/afirmaciones-sin-cambio';
import type { CambioDeRonda } from '@api/services/agent/round-ledger';

const ANTES = '(?<![\\p{L}\\p{N}])';
const DESPUES = '(?![\\p{L}\\p{N}])';

/** Los verbos que dicen que cambió un TEXTO. «Agregué» o «creé» no: agregan al lado. */
const PRIMERA_PERSONA =
  'reescribí|volví a (?:escribir|redactar|armar)|redacté|escribí|rehíce|rehice|reformulé|reemplacé|actualicé|' +
  'modifiqué|cambié|corregí|ajusté|adapté|edité|completé|desarrollé|amplié|resumí|acorté|condensé|sinteticé|' +
  'simplifiqué|traduje|rearmé|armé|preparé|mejoré|reorganicé|transformé|convertí';

const IMPERSONAL =
  'se (?:actualiz|modific|cambi|ajust|adapt|redact|reemplaz|reformul|complet|simplific|condens|mejor)(?:ó|aron)|' +
  'se (?:reescrib|corrig|resum|convirt)(?:ió|ieron)|se rehi(?:zo|cieron)';

const PARTICIPIO =
  '(?:qued[oó]|quedaron|est[aá]n?|fueron|fue|han sido|ha sido) ' +
  '(?:reescrit|redactad|actualizad|modificad|cambiad|ajustad|adaptad|corregid|reemplazad|resumid|rehech|simplificad)\\p{L}*';

const CAMBIO_DE_TEXTO = new RegExp(`${ANTES}(?:${PRIMERA_PERSONA}|${IMPERSONAL}|${PARTICIPIO})${DESPUES}`, 'giu');

/** Donde lo que cambió puede ir antes del verbo: «@[A] quedó actualizada». */
const CON_SUJETO_ANTES = new RegExp(`^(?:${IMPERSONAL}|${PARTICIPIO})$`, 'iu');

/** «las lecciones», «las cinco lecciones», «todas las lecciones del curso». */
const LAS_LECCIONES = new RegExp(`${ANTES}las (?:[\\p{L}\\p{N}]+ )?lecciones${DESPUES}`, 'iu');

/** El renglón de una lista: con viñeta, con número, o que arranca nombrando la pieza. */
const RENGLON = /^(?:[-*•]\s|\d+[.)]|[*_\s]*⟦)/u;

export interface ReescrituraSinDecir {
  id?: string;
  title: string;
}

/**
 * De una cláusula, los tramos que hablan de un texto que cambió: desde el verbo
 * hasta el verbo siguiente, sea cual sea. En «Reescribí @[A] y agregué preguntas
 * sobre @[B]» el tramo termina en «agregué», así que B no queda dicha.
 */
function tramosDeTexto(clausula: string): string[] {
  const deTexto = [...clausula.matchAll(CAMBIO_DE_TEXTO)];
  const cortes = [...deTexto, ...clausula.matchAll(VERBO_DE_CAMBIO)].map((verbo) => verbo.index ?? 0);

  return deTexto.flatMap((verbo) => {
    const donde = verbo.index ?? 0;

    if (negado(clausula, donde)) return [];

    const hasta = Math.min(clausula.length, ...cortes.filter((corte) => corte >= donde + verbo[0].length));
    const desde = CON_SUJETO_ANTES.test(verbo[0]) ? 0 : donde;

    return [clausula.slice(desde, hasta)];
  });
}

export function reescriturasSinDecir(params: {
  /** Todo lo que la docente lee de esta respuesta. */
  texto: string;
  cambios: ReadonlyArray<CambioDeRonda>;
}): ReescrituraSinDecir[] {
  const reescritas = params.cambios.filter((cambio) => cambio.accion === 'reescribio');

  if (reescritas.length === 0) return [];

  const dichas = new Set<string>();
  const { frases: todas, enlaces } = frases(params.texto);

  /** Las lecciones reescritas que este pedazo de texto nombra, salvo que hable de sus preguntas. */
  const anotar = (tramo: string): void => {
    const preguntas = PALABRAS_DE_PREGUNTAS.exec(tramo)?.index ?? Infinity;

    for (const marca of tramo.matchAll(MARCA_DE_ENLACE)) {
      const titulo = enlaces[Number(marca[1])];

      if (titulo && (marca.index ?? 0) < preguntas) dichas.add(normalizar(titulo));
    }

    const plano = normalizar(tramo);

    for (const { objeto } of reescritas) {
      const donde = plano.indexOf(normalizar(objeto));

      if (donde >= 0 && donde < preguntas) dichas.add(normalizar(objeto));
    }
  };

  let bajoUnaIntroduccion = false;

  for (const frase of todas) {
    if (esPregunta(frase)) {
      bajoUnaIntroduccion = false;
      continue;
    }

    const tramos = frase.split(SEPARADOR).flatMap(tramosDeTexto);

    if (tramos.length > 0) {
      const lecciones = tramos.some((tramo) => {
        const donde = LAS_LECCIONES.exec(tramo)?.index;

        return donde !== undefined && donde < (PALABRAS_DE_PREGUNTAS.exec(tramo)?.index ?? Infinity);
      });

      if (lecciones) return [];

      tramos.forEach(anotar);
      bajoUnaIntroduccion = /:\s*\p{P}*$/u.test(frase);
      continue;
    }

    if (bajoUnaIntroduccion && RENGLON.test(frase)) {
      anotar(frase);
      continue;
    }

    bajoUnaIntroduccion = false;
  }

  return reescritas
    .filter(({ objeto }) => !dichas.has(normalizar(objeto)))
    .map(({ objeto, entidad }) => ({ ...(entidad ? { id: entidad.id } : {}), title: objeto }));
}
