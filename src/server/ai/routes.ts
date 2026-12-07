import { application } from '@application'
import { agentWorkspaceStorageService } from '@main/ai/agents/AgentWorkspaceStorageService'
import { aiHandlers } from '@main/ipc/handlers/ai'
import { binaryHandlers } from '@main/ipc/handlers/binary'
import { mcpHandlers } from '@main/ipc/handlers/mcp'
import { translateHandlers } from '@main/ipc/handlers/translate'
import { webSearchHandlers } from '@main/ipc/handlers/webSearch'
import { BABELDOC_TOOL_NAME } from '@shared/data/presets/binaryTools'
import { aiRequestSchemas } from '@shared/ipc/schemas/ai'
import { binaryRequestSchemas } from '@shared/ipc/schemas/binary'
import { mcpRequestSchemas } from '@shared/ipc/schemas/mcp'
import { translateRequestSchemas } from '@shared/ipc/schemas/translate'
import { webSearchRequestSchemas } from '@shared/ipc/schemas/webSearch'

import type { WorkspaceService } from '../features/workspace/WorkspaceService'
import type { RpcRegistry } from '../transport/registry'

/**
 * Chat-path IpcApi routes, served by the upstream handlers over HTTP.
 *
 * The desktop app registers every domain at once. The web build starts with the
 * domains the chat core needs and adds the rest as their feature areas land, so
 * a route that has no web implementation fails with `ROUTE_NOT_FOUND` instead of
 * reaching a desktop-only service.
 */
export interface AiRouteOptions {
  workspaceService?: WorkspaceService
}

/**
 * The `claude-code` runtime is deferred (it needs a server-side binary and a
 * subprocess policy — see docs/architecture/feature-migration.md). Registering
 * its binary routes would only reach a service the web runtime does not start,
 * so leave them out and let callers see `ROUTE_NOT_FOUND`.
 */
type DeferredClaudeCodeRoute =
  | 'ai.claude_code.binary.status'
  | 'ai.claude_code.binary.ensure'
  | 'ai.claude_code.binary.retry'

const deferredClaudeCodeRoutes: ReadonlySet<string> = new Set<DeferredClaudeCodeRoute>([
  'ai.claude_code.binary.status',
  'ai.claude_code.binary.ensure',
  'ai.claude_code.binary.retry'
])

const webAiRequestSchemas = Object.fromEntries(
  Object.entries(aiRequestSchemas).filter(([route]) => !deferredClaudeCodeRoutes.has(route))
) as Omit<typeof aiRequestSchemas, DeferredClaudeCodeRoute>

export function registerAiRoutes(registry: RpcRegistry, options: AiRouteOptions = {}): void {
  const handlers = {
    ...aiHandlers,
    'ai.agent.workspace.register': async (input: { path: string; name?: string }) => {
      const match = /^\/workspaces\/([A-Za-z0-9_-]{8,64})$/.exec(input.path)
      if (!match || !options.workspaceService) {
        throw new Error('Workspace must be created on the server before it is attached to an agent')
      }
      const workspace = await agentWorkspaceStorageService.registerWorkspace(
        options.workspaceService.pathFor(match[1]),
        { name: input.name }
      )
      // The RPC response travels to the browser too; never echo the host path.
      return { ...workspace, path: input.path }
    }
  }
  registry.register(webAiRequestSchemas, handlers)
}

/**
 * Capability routes owned by the settings surfaces: web-search provider checks,
 * MCP server interactions, and the one binary tool the translate page installs.
 *
 * Only BabelDOC is exposed. `binary.install_tool` resolves a fixed recipe by
 * name, but the desktop surface also lets the user add arbitrary npm/pipx
 * recipes (`binary.add_custom_tool`); that route stays unregistered so an
 * authenticated browser cannot turn the server into a package-install target
 * beyond what the PDF feature needs.
 */
const webBinaryRoutes = {
  'binary.get_tool_snapshots': binaryRequestSchemas['binary.get_tool_snapshots'],
  'binary.install_tool': binaryRequestSchemas['binary.install_tool']
} as const

const webBinaryHandlers = {
  'binary.get_tool_snapshots': binaryHandlers['binary.get_tool_snapshots'],
  'binary.install_tool': async (request: { name: string; targetVersion?: string }) => {
    if (request.name !== BABELDOC_TOOL_NAME) {
      throw new Error(`The web build can only install ${BABELDOC_TOOL_NAME}`)
    }
    return application.get('BinaryManager').installByName(request)
  }
} as const

export function registerCapabilityRoutes(registry: RpcRegistry): void {
  registry.register(webSearchRequestSchemas, webSearchHandlers)
  registry.register(mcpRequestSchemas, mcpHandlers)
  registry.register(webBinaryRoutes, webBinaryHandlers)
}

/**
 * Translation routes. `translate.open` streams text through `ai.stream.*`; the
 * PDF routes drive the BabelDOC sidecar, which the server runs with the tools
 * `BinaryManager` installs under `DATA_DIR`.
 */
const translateRoutes = {
  'translate.open': translateRequestSchemas['translate.open'],
  'translate.pdf.start': translateRequestSchemas['translate.pdf.start'],
  'translate.pdf.cancel': translateRequestSchemas['translate.pdf.cancel']
} as const

const translateRouteHandlers = {
  'translate.open': translateHandlers['translate.open'],
  'translate.pdf.start': translateHandlers['translate.pdf.start'],
  'translate.pdf.cancel': translateHandlers['translate.pdf.cancel']
} as const

export function registerTranslateRoutes(registry: RpcRegistry): void {
  registry.register(translateRoutes, translateRouteHandlers)
}
