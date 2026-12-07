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

/** Models documented to run the plain Responses `web_search` tool. */
const NATIVE_WEB_SEARCH_MODEL = /^deepseek-v4-pro(?:[-.]|$)/

export function rewriteDeepSeekWebSearchBody(body: BodyInit | null | undefined): BodyInit | null | undefined {
  if (typeof body !== 'string') return body

  let json: Record<string, unknown>
  try {
    json = JSON.parse(body) as Record<string, unknown>
  } catch {
    return body
  }

  if (!Array.isArray(json.tools)) return body
  // deepseek-v4-pro runs the plain web_search tool; leave it untouched.
  if (typeof json.model === 'string' && NATIVE_WEB_SEARCH_MODEL.test(json.model)) return body

  const tools = json.tools as Array<{ type?: string; name?: string }>
  if (!tools.some((tool) => tool?.type === 'web_search')) return body

  const rewritten: Array<{ type?: string; name?: string }> = []
  let readerDeclared = tools.some((tool) => tool?.type === 'deepseek_read_url')
  for (const tool of tools) {
    if (tool?.type === 'web_search') {
      rewritten.push({ type: 'deepseek_web_search' })
      continue
    }
    if (tool?.type === 'function' && tool?.name === WEB_FETCH_TOOL_NAME) {
      // First client fetch becomes the server reader; duplicates are dropped.
      if (!readerDeclared) {
        rewritten.push({ type: 'deepseek_read_url' })
        readerDeclared = true
      }
      continue
    }
    rewritten.push(tool)
  }

  return JSON.stringify({ ...json, tools: rewritten })
}
