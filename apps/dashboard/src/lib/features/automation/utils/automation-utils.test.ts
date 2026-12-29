/**
 * Lo que copia quien conecta un asistente (MCP) con su empresa.
 *
 * Lleva la clave de la empresa, así que importan dos cosas: a qué dirección la
 * manda y qué programa la recibe.
 */
const entorno = vi.hoisted(() => ({ PUBLIC_SERVER_URL: 'https://api.midespliegue.test/' as string | undefined }));

vi.mock('$env/dynamic/public', () => ({ env: entorno }));

const { getClaudeCodeSnippet, getCodexSnippet, getCopyableServerCommand, getCursorSnippet, getOpenCodeSnippet } =
  await import('./automation-utils');

const INSTRUCCIONES = {
  'Claude Code': getClaudeCodeSnippet,
  Codex: getCodexSnippet,
  Cursor: getCursorSnippet,
  OpenCode: getOpenCodeSnippet
};

beforeEach(() => {
  entorno.PUBLIC_SERVER_URL = 'https://api.midespliegue.test/';
});

describe.each(Object.entries(INSTRUCCIONES))('las instrucciones para %s', (_, instrucciones) => {
  it('mandan la clave a la API de este despliegue', () => {
    const texto = instrucciones('clave-de-prueba');

    expect(texto).toContain('clave-de-prueba');
    expect(texto).toMatch(/CLASSROOMIO_API_URL"?[=:] ?"?https:\/\/api\.midespliegue\.test["\s]/);
    expect(texto).not.toMatch(/classroomio\.(com|dev)/);
  });

  it('sin la dirección configurada dejan un hueco, no la de otro servidor', () => {
    entorno.PUBLIC_SERVER_URL = undefined;

    expect(instrucciones(null)).toContain('<your-api-url>');
    expect(instrucciones(null)).not.toMatch(/https:\/\/[^"\s]*classroomio/);
  });

  it('fijan la versión del programa que recibe la clave', () => {
    expect(instrucciones(null)).toMatch(/@classroomio\/mcp@\d+\.\d+\.\d+/);
    expect(instrucciones(null)).not.toMatch(/@classroomio\/mcp(?!@\d)/);
  });
});

it('el comando suelto también lleva la versión', () => {
  expect(getCopyableServerCommand()).toMatch(/^npx -y @classroomio\/mcp@\d+\.\d+\.\d+$/);
});
