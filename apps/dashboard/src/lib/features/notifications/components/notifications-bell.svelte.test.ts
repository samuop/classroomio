import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';

import NotificationsBell from './notifications-bell.svelte';
import { failedEmailsApi } from '../api/failed-emails.svelte';
import type { FailedEmail } from '../utils/types';

const { esAdmin, empresa } = vi.hoisted(() => {
  /** Un store mínimo: `svelte/store` no se puede importar antes de los mocks. */
  const guardar = <T>(inicial: T) => {
    let valor = inicial;
    const quienes = new Set<(v: T) => void>();

    return {
      subscribe: (avisar: (v: T) => void) => {
        quienes.add(avisar);
        avisar(valor);

        return () => quienes.delete(avisar);
      },
      set: (nuevo: T) => {
        valor = nuevo;
        quienes.forEach((avisar) => avisar(nuevo));
      }
    };
  };

  return { esAdmin: guardar(true), empresa: guardar({ id: 'org-1' }) };
});

vi.mock('$lib/utils/store/org', () => ({ isOrgAdmin: esAdmin, currentOrg: empresa }));

/**
 * La campana cuenta los correos que no llegaron. Antes era un adorno: decía siempre
 * que no había nada, también cuando una invitación se había perdido.
 */
const CORREO: FailedEmail = {
  id: 'c1',
  para: 'ana@gmail.co',
  correo: 'Invitación a un curso',
  motivo: 'La dirección no existe o no recibe correos.',
  parecido: 'ana@gmail.com',
  empresa: 'Cliente',
  createdAt: '2026-12-29T03:00:00.000Z'
};

describe('la campana', () => {
  beforeEach(() => {
    esAdmin.set(true);
    empresa.set({ id: 'org-1' });
    failedEmailsApi.emails = [];
    vi.spyOn(failedEmailsApi, 'load').mockImplementation(async () => {
      failedEmailsApi.emails = [CORREO, { ...CORREO, id: 'c2', parecido: null, empresa: null }];
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marca cuántos hay y, al abrirla, dice a quién, qué, por qué y la dirección probable', async () => {
    render(NotificationsBell);

    expect((await screen.findByTestId('notifications-count')).textContent?.trim()).toBe('2');

    await fireEvent.click(screen.getByRole('button', { name: /2/ }));

    await waitFor(() => expect(screen.getAllByText('ana@gmail.co')).toHaveLength(2));
    expect(screen.getAllByText(/La dirección no existe/)).toHaveLength(2);
    // En hora argentina: las 3 de la mañana en Londres son las 12 de la noche acá. (El mes en español no se
    // puede fijar en este arnés: ver `source-card.svelte.test.ts`.)
    expect(screen.getByText(/Invitación a un curso · Cliente · 29 de \w+ de 2026, 00:00/)).toBeTruthy();
    expect(screen.getAllByText(/ana@gmail\.com/)).toHaveLength(1);
  });

  it('«ya lo resolví» saca ese y deja los otros', async () => {
    const descartar = vi.spyOn(failedEmailsApi, 'dismiss').mockResolvedValue(undefined);
    render(NotificationsBell);

    await fireEvent.click(await screen.findByRole('button', { name: /2/ }));
    const botones = await screen.findAllByText('Listo, ya lo resolví');
    await fireEvent.click(botones[1]);

    expect(descartar).toHaveBeenCalledWith('c2');
  });

  it('a quien no administra la empresa no le pregunta ni le muestra nada', async () => {
    esAdmin.set(false);
    failedEmailsApi.emails = [CORREO];

    render(NotificationsBell);
    await Promise.resolve();

    expect(failedEmailsApi.load).not.toHaveBeenCalled();
    expect(screen.queryByTestId('notifications-count')).toBeNull();
  });

  it('pregunta una vez por empresa, no en bucle', async () => {
    render(NotificationsBell);
    await screen.findByTestId('notifications-count');

    expect(failedEmailsApi.load).toHaveBeenCalledTimes(1);

    empresa.set({ id: 'org-2' });
    await waitFor(() => expect(failedEmailsApi.load).toHaveBeenCalledTimes(2));
    expect(failedEmailsApi.load).toHaveBeenLastCalledWith('org-2');
  });
});
