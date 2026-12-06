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
 * Every other function tool is dropped in the same pass for the same reason: the server tools
 * cannot be declared together with custom function calling, and the official chat demo sends
 * only the two server tools. Leaving a function in the body makes DeepSeek fall back to inline
 * `【cite:N】` text instead of the structured `url_citation` annotations the app renders.
 *
 * For the same reason the client citation contract is removed from `instructions`: server tools
 * report annotated spans instead of result ids, so `[cite:ID]` has nothing to bind to and the
 * model ends up inventing `【cite:N】` markers. The chat demo sends no citation instructions.
 */

import { WEB_FETCH_TOOL_NAME } from '@shared/ai/builtinTools'

/** Models documented to run the plain Responses `web_search` tool. */
const NATIVE_WEB_SEARCH_MODEL = /^deepseek-v4-pro(?:[-.]|$)/

/** `<citations>` block from `CITATIONS_SYSTEM_PROMPT`, plus the blank line it was joined with. */
const CLIENT_CITATIONS_BLOCK = /<citations>[\s\S]*?<\/citations>\s*/g

function withoutClientCitationPrompt(json: Record<string, unknown>): Record<string, unknown> {
  const instructions = json.instructions
  if (typeof instructions !== 'string' || !instructions.includes('<citations>')) return json
  return { ...json, instructions: instructions.replace(CLIENT_CITATIONS_BLOCK, '').trimStart() }
}

export function rewriteDeepSeekWebSearchBody(body: BodyInit | null | undefined): BodyInit | null | undefined {
  if (typeof body !== 'string') return body

  let json: Record<string, unknown>
  try {
    json = JSON.parse(body) as Record<string, unknown>
  } catch {
    return body
  }

  if (!Array.isArray(json.tools)) return body

  const tools = json.tools as Array<{ type?: string; name?: string }>
  if (!tools.some((tool) => tool?.type === 'web_search' || tool?.type === 'deepseek_web_search')) return body

  const withoutPrompt = withoutClientCitationPrompt(json)
  // deepseek-v4-pro runs the plain web_search tool already; only the prompt changes.
  if (typeof json.model === 'string' && NATIVE_WEB_SEARCH_MODEL.test(json.model)) {
    return withoutPrompt === json ? body : JSON.stringify(withoutPrompt)
  }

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
    // Server tools and custom function calling cannot share a DeepSeek request; keep the
    // request on the chat-demo shape instead of letting the function tools win.
    if (tool?.type === 'function') continue
    rewritten.push(tool)
  }

  return JSON.stringify({ ...withoutPrompt, tools: rewritten })
}
