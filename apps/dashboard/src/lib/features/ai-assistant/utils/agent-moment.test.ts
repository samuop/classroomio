import {
  claseDeLaHerramienta,
  iconoDelMomento,
  leTocaALaDocente,
  pasosDelMensaje,
  poseDelIcono,
  puntosALaVista
} from './agent-moment';

/**
 * El momento del agente: lo que decide el ícono de la línea, la pose de la marca
 * y los puntos de los pasos.
 */

const herramienta = (nombre: string, state: string) => ({ type: `tool-${nombre}`, state });

describe('la clase de cada herramienta', () => {
  it('las que miran son consultas', () => {
    for (const nombre of [
      'get_course_structure',
      'read_source',
      'search_document',
      'fetch_documentation_url',
      'inspect_spreadsheet',
      'analyze_source_changes',
      'check_course_go_live_readiness',
      'list_course_outline',
      'find_statements_in_course',
      'confirm_change_applied'
    ]) {
      expect(claseDeLaHerramienta(nombre), nombre).toBe('CONSULTA');
    }
  });

  it('las que tocan el curso son cambios, y una desconocida también', () => {
    for (const nombre of ['write_lesson', 'create_section', 'delete_lesson', 'go_live_course', 'herramienta_nueva']) {
      expect(claseDeLaHerramienta(nombre), nombre).toBe('CAMBIO');
    }
  });
});

describe('los pasos de un mensaje', () => {
  it('cuenta las herramientas en orden, sin las tarjetas del plan ni de los formularios', () => {
    const pasos = pasosDelMensaje([
      { type: 'text', text: 'Arranco.' },
      herramienta('read_source', 'output-available'),
      herramienta('generate_course_plan', 'output-available'),
      herramienta('ask_discovery_questions', 'output-available'),
      herramienta('write_lesson', 'output-error'),
      herramienta('create_section', 'input-available')
    ]);

    expect(pasos).toEqual([
      { nombre: 'read_source', clase: 'CONSULTA', enCurso: false, fallo: false },
      { nombre: 'write_lesson', clase: 'CAMBIO', enCurso: false, fallo: true },
      { nombre: 'create_section', clase: 'CAMBIO', enCurso: true, fallo: false }
    ]);
  });
});

describe('los puntos a la vista', () => {
  it('con pocos pasos, todos', () => {
    expect(puntosALaVista([1, 2, 3], 5)).toEqual({ antes: 0, puntos: [1, 2, 3] });
  });

  it('con muchos, los últimos, y el «+N» ocupa el lugar de un punto', () => {
    const { antes, puntos } = puntosALaVista([1, 2, 3, 4, 5, 6, 7], 5);

    expect(antes).toBe(3);
    expect(puntos).toEqual([4, 5, 6, 7]);
  });
});

describe('el ícono y la pose', () => {
  const linea = { shape: 'i18n' as const, key: 'x' };

  it('mientras trabaja, lo que hace: lee, escribe la lección o toca el curso', () => {
    expect(iconoDelMomento({ tipo: 'herramienta', nombre: 'read_source', linea }, null)).toBe('consultando');
    expect(iconoDelMomento({ tipo: 'herramienta', nombre: 'write_lesson', linea }, null)).toBe('redactando');
    expect(iconoDelMomento({ tipo: 'herramienta', nombre: 'delete_lesson', linea }, null)).toBe('cambiando');
    expect(iconoDelMomento({ tipo: 'escribiendo' }, null)).toBe('escribiendo');
    expect(iconoDelMomento({ tipo: 'pensando', titulo: null }, null)).toBe('pensando');
  });

  it('cuando terminó, cómo terminó gana sobre lo último que hacía', () => {
    const ahora = { tipo: 'escribiendo' as const };

    expect(iconoDelMomento(ahora, { tipo: 'LISTO' })).toBe('listo');
    expect(iconoDelMomento(ahora, { tipo: 'PREGUNTA', preguntas: 3 })).toBe('pregunta');
    expect(iconoDelMomento(ahora, { tipo: 'POR_APROBAR' })).toBe('confirmar');
    expect(iconoDelMomento(ahora, { tipo: 'PARADO' })).toBe('cortado');
    expect(iconoDelMomento(ahora, { tipo: 'FALLO' })).toBe('fallo');
  });

  it('la marca dice lo mismo con la forma: espera cuando le toca a la docente', () => {
    expect(poseDelIcono('pregunta')).toBe('espera');
    expect(poseDelIcono('confirmar')).toBe('espera');
    expect(poseDelIcono('escribiendo')).toBe('redactando');
    expect(poseDelIcono('listo')).toBe('termino');
  });

  it('le toca a la docente cuando le preguntó o le dejó algo para aprobar', () => {
    expect(leTocaALaDocente({ tipo: 'PREGUNTA', preguntas: 1 })).toBe(true);
    expect(leTocaALaDocente({ tipo: 'POR_APROBAR' })).toBe(true);
    expect(leTocaALaDocente({ tipo: 'LISTO' })).toBe(false);
    expect(leTocaALaDocente(null)).toBe(false);
  });
});
