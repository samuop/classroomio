import { fireEvent, render, screen } from '@testing-library/svelte';

import ExistingStudentsSection from './existing-students-section.svelte';

/**
 * Buscar, para sumarlo al curso, a alguien que YA está en el curso.
 *
 * No se ofrece (no hay nada que sumarle), y la búsqueda contestaba «Ningún
 * alumno coincide»: se leía como que esa persona no existía (2026-12-30).
 */

const alumno = (id: string, email: string) => ({ id, profileId: `p-${id}`, name: email.split('@')[0], email });

async function buscar(texto: string, students: unknown[], alreadyIn: unknown[]) {
  render(ExistingStudentsSection, {
    props: { students, alreadyIn, onSearchValueChange: vi.fn(), onAssign: vi.fn() } as never
  });

  if (texto)
    await fireEvent.input(screen.getByPlaceholderText('Buscar alumnos de la organización'), {
      target: { value: texto }
    });
}

const HUGO = alumno('1', 'hugo@ejemplo.test');
const CARLA = alumno('2', 'carla@ejemplo.test');

describe('buscar entre los alumnos de la empresa', () => {
  it('si el único que coincide ya está en el curso, lo dice', async () => {
    await buscar('ejemplo', [], [HUGO]);

    expect(await screen.findByText('hugo@ejemplo.test ya está en este curso')).toBeInTheDocument();
    expect(screen.queryByText('Ningún alumno coincide con tu búsqueda.')).not.toBeInTheDocument();
  });

  it('si además hay otros para sumar, muestra las dos cosas', async () => {
    await buscar('ejemplo', [CARLA], [HUGO]);

    expect(await screen.findByText('hugo@ejemplo.test ya está en este curso')).toBeInTheDocument();
    expect(screen.getByText('carla@ejemplo.test')).toBeInTheDocument();
  });

  it('sin buscar a nadie, no nombra a los que ya están', async () => {
    await buscar('', [CARLA], [HUGO]);

    expect(screen.queryByText(/ya está en este curso/)).not.toBeInTheDocument();
  });

  it('si de verdad no coincide nadie, sigue diciéndolo', async () => {
    await buscar('zzz', [], []);

    expect(await screen.findByText('Ningún alumno coincide con tu búsqueda.')).toBeInTheDocument();
  });
});
