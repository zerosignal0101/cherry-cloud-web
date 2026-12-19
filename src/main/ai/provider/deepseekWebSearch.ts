/**
 * DeepSeek's Responses API only runs the OpenAI-shaped `{"type":"web_search"}` tool on
 * `deepseek-v4-pro`; every other model silently ignores it (api-docs.deepseek.com/guides/responses_api).
 * Those models serve DeepSeek's own server tool instead — `deepseek_web_search` — which the V4.1
 * Flash line needs, otherwise the request carries no search capability at all and the model falls
 * back to fetching URLs by hand.
 *
 * `@ai-sdk/openai` drops tool ids outside its allowlist, so the swap has to happen on the
 * serialized body rather than through a provider-tool factory. `web_search` and
 * `deepseek_web_search` cannot be declared together (400), so this replaces, never appends.
 *
 * The client `web_fetch` function has no counterpart on this path: DeepSeek's own
 * `deepseek_read_url` covers the same ground server-side, and the official chat demo pairs it
 * with `deepseek_web_search` instead of shipping a fetch function next to the server tools.
 *
 * Every other function tool is passed through untouched. DeepSeek documents that its server
 * tools cannot be declared together with custom function calling, and stripping the functions
 * does keep the server path clean — but it also removes MCP, knowledge base and `fs_read` from
 * the turn, and a request reduced to the two server tools measurably weakens the answer. The
 * app keeps its own tools and accepts that the server search may degrade instead.
 */

import { WEB_FETCH_TOOL_NAME } from '@shared/ai/builtinTools'
import { ENDPOINT_TYPE, type EndpointType, type Model } from '@shared/data/types/model'
import type { Provider } from '@shared/data/types/provider'
import { getRawModelId } from '@shared/utils/model'
import { matchesPreset } from '@shared/utils/provider'

/** Models documented to run the plain Responses `web_search` tool. */
const NATIVE_WEB_SEARCH_MODEL = /^deepseek-v4-pro(?:[-.]|$)/

/**
 * Request-scoped header marking a chat request that should always carry
 * DeepSeek's server URL reader, even when web search is off. The provider fetch
 * wrapper consumes and strips it before the request reaches the API.
 */
export const DEEPSEEK_READ_URL_BASELINE_HEADER = 'x-cherry-deepseek-read-url'

/**
 * Whether this DeepSeek model/endpoint needs the body rewrite
 * (`deepseek_web_search` / `deepseek_read_url`) rather than the native
 * Responses `web_search` tool.
 */
export function usesDeepSeekServerWebTools(
  model: Model,
  provider: Pick<Provider, 'id' | 'presetProviderId'>,
  endpointType: EndpointType | undefined
): boolean {
  if (endpointType !== ENDPOINT_TYPE.OPENAI_RESPONSES) return false
  if (!matchesPreset(provider, 'deepseek')) return false
  return !NATIVE_WEB_SEARCH_MODEL.test(getRawModelId(model))
}

export interface DeepSeekWebSearchRewriteOptions {
  /**
   * Keep the server reader tool declared even when the request carries no
   * `web_search` tool. Toggling search then only adds/removes
   * `deepseek_web_search`, leaving the prompt prefix stable for context caching.
   */
  ensureReadUrl?: boolean
}

export function rewriteDeepSeekWebSearchBody(
  body: BodyInit | null | undefined,
  options: DeepSeekWebSearchRewriteOptions = {}
): BodyInit | null | undefined {
  if (typeof body !== 'string') return body

  let json: Record<string, unknown>
  try {
    json = JSON.parse(body) as Record<string, unknown>
  } catch {
    return body
  }

  // deepseek-v4-pro runs the plain web_search tool; leave it untouched.
  if (typeof json.model === 'string' && NATIVE_WEB_SEARCH_MODEL.test(json.model)) return body

  const tools = Array.isArray(json.tools) ? (json.tools as Array<{ type?: string; name?: string }>) : []
  const hasWebSearch = tools.some((tool) => tool?.type === 'web_search')
  if (!hasWebSearch && options.ensureReadUrl !== true) return body

  const rewritten: Array<{ type?: string; name?: string }> = []
  // Keep the server reader as a constant baseline when requested, and append
  // search after it, so search on/off requests share the same prompt prefix.
  rewritten.push({ type: 'deepseek_read_url' })
  if (hasWebSearch) rewritten.push({ type: 'deepseek_web_search' })
  for (const tool of tools) {
    if (!tool) continue
    if (tool.type === 'web_search' || tool.type === 'deepseek_web_search' || tool.type === 'deepseek_read_url') continue
    // Client fetch is replaced by the server reader above; duplicates are dropped.
    if (tool.type === 'function' && tool.name === WEB_FETCH_TOOL_NAME) continue
    rewritten.push(tool)
  }

  return JSON.stringify({ ...json, tools: rewritten })
}
