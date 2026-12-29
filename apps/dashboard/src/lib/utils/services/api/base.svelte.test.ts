import { BaseApi } from './base.svelte';

/**
 * Por acá pasa todo lo que contesta el servidor: los errores salen en español y lo
 * que salió bien no se toca.
 */
class Pedido extends BaseApi {
  contestar(cuerpo: unknown, status = 200) {
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const requestFn = async () => new Response(JSON.stringify(cuerpo), { status });

    return this.execute({ requestFn: requestFn as never, logContext: 'prueba', onSuccess, onError }).then(() => ({
      onSuccess,
      onError
    }));
  }
}

describe('lo que contesta el servidor', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('un error llega traducido, con su código intacto', async () => {
    const { onSuccess, onError } = await new Pedido().contestar({
      success: false,
      error: 'Lesson not found',
      code: 'LESSON_NOT_FOUND'
    });

    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        error: 'No lo encontramos. Puede que lo hayan eliminado: recargá la página.',
        code: 'LESSON_NOT_FOUND'
      })
    );
  });

  it('una respuesta que salió bien llega tal cual, aunque traiga un texto en inglés', async () => {
    const cuerpo = { success: true, message: 'Image uploaded successfully', data: { error: 'Not found' } };
    const { onSuccess, onError } = await new Pedido().contestar(cuerpo);

    expect(onError).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledWith(cuerpo);
  });
});
