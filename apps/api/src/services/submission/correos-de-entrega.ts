/**
 * Los dos correos de una entrega: al alumno cuando cambia de estado, al equipo
 * cuando alguien entrega.
 *
 * Se arman acá y no en `@cio/email` porque no son plantillas editables. Por eso
 * se les escapó a las dos pasadas a español: hasta el 2026-12-29 salían en inglés.
 */

export interface CorreoArmado {
  subject: string;
  content: string;
}

const ESTADOS: Record<number, string> = { 1: 'Enviado', 2: 'En progreso', 3: 'Calificado' };
const CALIFICADO = 3;

/** Los nombres y los títulos los escribe la gente, y esto es HTML. */
function texto(valor: string): string {
  return valor.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function correoDeCambioDeEstado(entrega: {
  alumno?: string | null;
  ejercicio: string;
  curso: string;
  leccion?: string | null;
  estado: number;
  nota: number;
  maximo: number;
  enlace: string;
}): CorreoArmado {
  const saludo = entrega.alumno?.trim() ? `Hola, ${texto(entrega.alumno.trim())}:` : 'Hola:';
  const estado = ESTADOS[entrega.estado] ?? 'Actualizado';
  const donde = entrega.leccion
    ? `Es de la lección <strong>${texto(entrega.leccion)}</strong>, del curso <strong>${texto(entrega.curso)}</strong>.`
    : `Es del curso <strong>${texto(entrega.curso)}</strong>.`;
  const calificado = entrega.estado === CALIFICADO;

  return {
    subject: calificado ? `Ya está tu nota de ${entrega.ejercicio}` : `Novedades de tu entrega de ${entrega.ejercicio}`,
    content: `
    <p>${saludo}</p>
    <p>Tu entrega de <strong>${texto(entrega.ejercicio)}</strong> pasó a <strong>${estado}</strong>.</p>
    ${calificado ? `<p>Tu nota: ${entrega.nota} de ${entrega.maximo}.</p>` : ''}
    <p>${donde}</p>
    <a class="button" href="${entrega.enlace}">${calificado ? 'Ver el resultado' : 'Abrir el ejercicio'}</a>
  `
  };
}

export function correoDeEntregaNueva(entrega: {
  alumno: string;
  ejercicio: string;
  enlaceAlEjercicio: string;
  enlaceALasEntregas: string;
}): CorreoArmado {
  return {
    subject: `Entrega nueva: ${entrega.ejercicio}`,
    content: `
    <p>Hola:</p>
    <p><strong>${texto(entrega.alumno)}</strong> entregó el ejercicio <a href="${entrega.enlaceAlEjercicio}">${texto(entrega.ejercicio)}</a>.</p>
    <p>Podés verla y corregirla desde las entregas del curso.</p>
    <div>
      <a class="button" href="${entrega.enlaceALasEntregas}">Ver las entregas</a>
    </div>
  `
  };
}
