import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'svelte/compiler';

/**
 * Ninguna pantalla con texto en inglés escrito a mano.
 *
 * `claves-en-uso` cuida lo que pasa por `es.json`. Lo que se escribe directo en la
 * plantilla no pasa por ahí, y por eso dos pasadas a español dejaron cosas atrás:
 * «Press / or write something…» en el editor de lecciones, «Free» y «Enroll» en la
 * portada pública. Acá se lee cada componente con el compilador de Svelte y se
 * miran sólo los textos y los atributos que alguien lee o escucha.
 *
 * Un respaldo (`$t('…') || 'Search'`) no cuenta: sólo se ve si falta la clave, y de
 * eso se ocupa la otra prueba. En `packages/ui` sí cuenta, porque ahí los textos son
 * los que quedan si nadie pasa otro.
 */
const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

/** Palabras que en español no existen o no se escriben así. */
const INGLES = new RegExp(
  `\\b(?:${[
    'the|and|or|of|to|with|without|your|you|my|this|that|these|from|for|by|in|on|at|is|are|was|were|be|been|has|have|had',
    'not|yet|only|all|any|no more|more|less|each|every|up to|here|there|please|must|cannot|can|will|should',
    'add|added|back|browse|cancel|check|choose|clear|click|close|collapse|comment|copy|create|created|crop|cut|delete',
    'deleted|disable|download|drag|drop|edit|enable|enroll|enrolled|enter|exit|expand|export|failed|fetch|file|files|find',
    'finish|finished|free|get|go|hide|import|invite|join|leave|loading|move|new|next|open|paste|pick|play|preview|previous',
    'publish|quit|remove|rename|replace|reply|request|resend|reset|restore|retry|run|running|save|saved|saving|search',
    'select|selected|send|sent|share|show|sign|skip|sort|start|stop|submit|submitted|switch|toggle|turn|type|undo|unknown',
    'update|updated|upgrade|upload|uploaded|uploading|view|visit|write|written',
    'answer|answers|author|average|class|content|course|courses|date|description|due|email|exercise|exercises|featured',
    'grade|grades|group|heading|image|learn|learner|learners|lesson|lessons|link|list|member|members|name|number|option',
    'options|organization|page|password|people|person|question|questions|review|reviews|role|row|score|section|sections',
    'settings|status|student|students|task|teacher|teachers|text|title|today|tomorrow|track|user|users|week|welcome',
    'yesterday|e\\.g|dark|light|empty|invalid|optional|required|something|powered'
  ].join('|')})\\b`,
  'i'
);

/** Los que se escriben igual y son español, una marca o un nombre propio. */
const NO_ES_INGLES =
  /\b(?:email|Google (?:Drive|Slides|Docs|Sheets)|Space Grotesk|Archivo Black|Open Sans|Enter|https?:\S+|\S+\.(?:com|svg|png|pdf|io)\S*)\b/gi;

const ATRIBUTOS =
  /^(?:placeholder|aria-label|aria-description|title|label|alt|description|heading|text|tooltip|helperMessage|subtitle|emptyTitle|emptyDescription|searchPlaceholder|confirmText|cancelText)$/;

/** Las propiedades de un componente cuyo valor por defecto es un texto a la vista. */
const TEXTO_POR_DEFECTO =
  /^(?:placeholder|title|label|alt|description|heading|text|tooltip|helperMessage|subtitle)$|(?:Label|Text|Title|Description|Placeholder|Message|Hint)$/;

/** Lo que está apagado y nadie ve; y las muestras de otra cosa. */
const APAGADO = [
  'apps/dashboard/src/lib/features/widget/',
  'apps/dashboard/src/routes/(app)/widget-preview/',
  'apps/dashboard/src/lib/features/org/components/quiz/',
  'apps/dashboard/src/routes/(app)/org/[slug]/quiz/',
  'packages/ui/src/custom/widget-layouts/',
  // El muestrario de tipos de pregunta y las animaciones: el panel no los usa.
  'packages/ui/src/custom/question-type-picker/',
  'packages/ui/src/custom/animation/',
  // Los planes del proyecto original.
  'packages/ui/src/custom/pricing-card/',
  'packages/ui/src/custom/pricing-toggle/'
];

/** Un nodo del árbol del compilador. */
type Nodo = { type?: string; start?: number; [campo: string]: unknown };

function fuentes(carpeta: string, extension: RegExp): string[] {
  return readdirSync(carpeta, { recursive: true, withFileTypes: true })
    .filter(({ name }) => extension.test(name) && !/stories|\.test\./.test(name))
    .filter((entrada) => entrada.isFile())
    .map((entrada) => join(entrada.parentPath, entrada.name))
    .filter((ruta) => !/node_modules|__fixtures__/.test(ruta));
}

const enIngles = (texto: string) => INGLES.test(texto.replace(/<[^>]*>/g, ' ').replace(NO_ES_INGLES, ' '));

/** Los textos en inglés de un componente, con su línea. */
export function textosEnIngles(fuente: string, conRespaldos: boolean): Array<{ linea: number; texto: string }> {
  const hallados: Array<{ linea: number; texto: string }> = [];

  const anotar = (nodo: Nodo, crudo: string) => {
    const texto = crudo.replace(/\s+/g, ' ').trim();
    if (!enIngles(texto)) return;

    hallados.push({ linea: fuente.slice(0, nodo.start ?? 0).split('\n').length, texto });
  };

  /** Una expresión que se dibuja: sus cadenas, sin entrar en condiciones ni llamadas. */
  const expresion = (nodo?: Nodo | null) => {
    if (!nodo) return;

    if (nodo.type === 'ConditionalExpression') {
      expresion(nodo.consequent as Nodo);
      expresion(nodo.alternate as Nodo);
    } else if (nodo.type === 'LogicalExpression') {
      if (nodo.operator === '&&' || conRespaldos) expresion(nodo.right as Nodo);
    } else if (nodo.type === 'Literal' && typeof nodo.value === 'string') {
      anotar(nodo, nodo.value);
    } else if (nodo.type === 'TemplateLiteral') {
      for (const parte of nodo.quasis as Array<Nodo & { value: { cooked: string } }>) anotar(parte, parte.value.cooked);
      for (const parte of nodo.expressions as Nodo[]) expresion(parte);
    }
  };

  const ver = (nodo: unknown): void => {
    if (Array.isArray(nodo)) return nodo.forEach(ver);
    if (!nodo || typeof nodo !== 'object') return;

    const n = nodo as Nodo;

    if (n.type === 'Text') return anotar(n, n.data as string);
    if (n.type === 'ExpressionTag') return expresion(n.expression as Nodo);

    if (n.type === 'Attribute') {
      if (!ATRIBUTOS.test(n.name as string) || n.value === true) {
        // Un `{#snippet}` o un objeto pasado como atributo no es texto a la vista.
        return;
      }

      for (const valor of [n.value].flat() as Nodo[]) {
        if (valor.type === 'Text') anotar(valor, valor.data as string);
        else expresion(valor.expression as Nodo);
      }

      return;
    }

    // `<style>` y `<script>` dentro de la plantilla, y el valor de las directivas.
    if (n.type === 'StyleSheet' || n.type === 'Comment' || /Directive$/.test(n.type ?? '')) return;
    if (n.type === 'RegularElement' && /^(?:style|script|code|pre)$/.test(n.name as string)) return;

    for (const campo of [
      'fragment',
      'nodes',
      'attributes',
      'body',
      'consequent',
      'alternate',
      'pending',
      'then',
      'catch',
      'fallback'
    ]) {
      ver(n[campo]);
    }
  };

  const arbol = parse(fuente, { modern: true }) as unknown as Nodo;
  ver(arbol.fragment);

  // Los textos por defecto: `let { placeholder = 'Write…' } = $props()`.
  const cuerpo = ((arbol.instance as Nodo | null)?.content as Nodo | undefined)?.body as Nodo[] | undefined;
  const props = (cuerpo ?? [])
    .flatMap((sentencia) => (sentencia.declarations as Nodo[] | undefined) ?? [])
    .filter(({ init }) => ((init as Nodo | null)?.callee as Nodo | undefined)?.name === '$props')
    .flatMap(({ id }) => ((id as Nodo).properties as Nodo[] | undefined) ?? []);

  for (const { key, value } of props) {
    const nombre = (key as Nodo | undefined)?.name as string | undefined;
    const porDefecto = value as Nodo | undefined;

    if (nombre && porDefecto?.type === 'AssignmentPattern' && TEXTO_POR_DEFECTO.test(nombre)) {
      expresion(porDefecto.right as Nodo);
    }
  }

  return hallados;
}

describe('pantallas en español', () => {
  it('reconoce el inglés donde alguien lo leería, y sólo ahí', () => {
    const textos = (fuente: string, conRespaldos = false) =>
      textosEnIngles(fuente, conRespaldos).map(({ texto }) => texto);

    expect(textos('<p>Search courses</p>')).toEqual(['Search courses']);
    expect(textos('<input placeholder="Write something" class="open" />')).toEqual(['Write something']);
    expect(textos("<p>{listo ? 'Saved' : 'Guardando'}</p>")).toEqual(['Saved']);
    expect(textos('<p>{`${n} lessons`}</p>')).toEqual(['lessons']);
    expect(textos('{#if a}<b>Next</b>{:else}<b>Atrás</b>{/if}')).toEqual(['Next']);
    expect(textos("<p>{estado === 'open' ? 'Abierto' : $t('close')}</p>")).toEqual([]);
    expect(textos("<p>{$t('a') || 'Search'}</p>")).toEqual([]);
    expect(textos("<p>{etiqueta ?? 'Free'}</p>", true)).toEqual(['Free']);
    expect(textos("<script>let { label = 'Next', type = 'open' } = $props();</script>")).toEqual(['Next']);
    expect(textos('<p>Buscar cursos por email en Google Drive</p>')).toEqual([]);
  });

  it('ninguna pantalla tiene texto en inglés escrito a mano', { timeout: 60_000 }, () => {
    const archivos = ['apps/dashboard/src', 'packages/ui/src']
      .flatMap((carpeta) => fuentes(join(REPO, carpeta), /\.svelte$/))
      .map((ruta) => ({ ruta, nombre: relative(REPO, ruta).split(sep).join('/') }))
      .filter(({ nombre }) => !APAGADO.some((prefijo) => nombre.startsWith(prefijo)));

    expect(archivos.length).toBeGreaterThan(700);

    const hallados = archivos.flatMap(({ ruta, nombre }) =>
      textosEnIngles(readFileSync(ruta, 'utf8'), nombre.startsWith('packages/')).map(
        ({ linea, texto }) => `${nombre}:${linea} ${texto}`
      )
    );

    expect(hallados).toEqual([]);
  });

  it('ningún aviso ni diálogo lleva el texto en inglés', { timeout: 60_000 }, () => {
    const AVISO = /\b(?:snackbar\.\w+|toast\.\w+|confirm|alert|prompt)\(\s*(['"`])((?:(?!\1).)*)\1/g;

    const hallados = ['apps/dashboard/src', 'packages/ui/src']
      .flatMap((carpeta) => fuentes(join(REPO, carpeta), /\.(?:svelte|ts)$/))
      .map((ruta) => ({ ruta, nombre: relative(REPO, ruta).split(sep).join('/') }))
      .filter(({ nombre }) => !APAGADO.some((prefijo) => nombre.startsWith(prefijo)))
      .flatMap(({ ruta, nombre }) =>
        [...readFileSync(ruta, 'utf8').matchAll(AVISO)]
          .map(([, , texto]) => texto)
          // Una clave de `es.json` no es un texto.
          .filter((texto) => !/^[\w${}-]+(?:\.[\w${}-]+)+$/.test(texto) && enIngles(texto))
          .map((texto) => `${nombre} ${texto}`)
      );

    expect(hallados).toEqual([]);
  });
});
