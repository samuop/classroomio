import type { AutomationKeyType } from './types';
import { brandName } from '$lib/utils/branding';
import { getExternalApiUrl } from '$lib/utils/services/api/base-url';

/**
 * El programa que conecta un asistente con la API, con la versión FIJA: es la que
 * corresponde a esta API (`packages/mcp`). Sin versión, `npx` baja la última que
 * publique el proyecto original y le entrega la clave de la empresa.
 */
const MCP_PACKAGE = '@classroomio/mcp@0.0.9';

function getServerPath() {
  return `npx -y ${MCP_PACKAGE}`;
}

export function getAutomationSetupSecret(secret: string | null) {
  return secret ?? '<paste-your-mcp-key>';
}

export function getClaudeCodeSnippet(secret: string | null) {
  const apiKey = getAutomationSetupSecret(secret);

  return `claude mcp add-json classroomio '{
  "command": "npx",
  "args": ["-y", "${MCP_PACKAGE}"],
  "env": {
    "CLASSROOMIO_API_URL": "${getExternalApiUrl()}",
    "CLASSROOMIO_API_KEY": "${apiKey}"
  }
}'`;
}

export function getCodexSnippet(secret: string | null) {
  const apiKey = getAutomationSetupSecret(secret);

  return `codex mcp add classroomio \\
  --env CLASSROOMIO_API_URL=${getExternalApiUrl()} \\
  --env CLASSROOMIO_API_KEY=${apiKey} \\
  -- ${getServerPath()}`;
}

export function getOpenCodeSnippet(secret: string | null) {
  const apiKey = getAutomationSetupSecret(secret);

  return `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "classroomio": {
      "type": "local",
      "command": ["npx", "-y", "${MCP_PACKAGE}"],
      "enabled": true,
      "environment": {
        "CLASSROOMIO_API_URL": "${getExternalApiUrl()}",
        "CLASSROOMIO_API_KEY": "${apiKey}"
      }
    }
  }
}`;
}

export function getCursorSnippet(secret: string | null) {
  const apiKey = getAutomationSetupSecret(secret);

  return `{
  "mcpServers": {
    "classroomio": {
      "command": "npx",
      "args": ["-y", "${MCP_PACKAGE}"],
      "env": {
        "CLASSROOMIO_API_URL": "${getExternalApiUrl()}",
        "CLASSROOMIO_API_KEY": "${apiKey}"
      }
    }
  }
}`;
}

export function getDefaultAutomationKeyLabel(type: AutomationKeyType) {
  switch (type) {
    case 'mcp':
      return `${brandName} MCP`;
    case 'api':
      return `${brandName} API`;
    case 'zapier':
      return `${brandName} Zapier`;
  }
}

export function getAutomationKeyTypeLabel(type: AutomationKeyType) {
  switch (type) {
    case 'mcp':
      return 'MCP';
    case 'api':
      return 'API';
    case 'zapier':
      return 'Zapier';
  }
}

export function getMaskedAutomationSecret(prefix: string) {
  return `${prefix}...`;
}

export function getCopyableServerCommand() {
  return getServerPath();
}
