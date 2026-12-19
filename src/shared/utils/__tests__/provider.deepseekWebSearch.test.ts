import { describe, expect, it } from 'vitest'

import { bundledCatalog } from '@cherrystudio/provider-registry/data'
import type { Model } from '@shared/data/types/model'
import { ENDPOINT_TYPE, MODEL_CAPABILITY, SERVER_TOOL } from '@shared/data/types/model'
import type { Provider } from '@shared/data/types/provider'
import { isBuiltinWebSearchAvailable, resolveWebToolRoutes } from '@shared/utils/provider'

const model = (apiModelId: string, overrides: Partial<Model> = {}): Model => ({
  id: `deepseek::${apiModelId}`,
  providerId: 'deepseek',
  apiModelId,
  name: apiModelId,
  capabilities: [MODEL_CAPABILITY.FUNCTION_CALL],
  supportsStreaming: true,
  isEnabled: true,
  isHidden: false,
  ...overrides
})

const deepseekProvider = bundledCatalog.providers.providers.find(
  (provider) => provider.id === 'deepseek'
) as unknown as Provider

// Local adaptation (Web fork): provider-registry 0.11.0 narrowed DeepSeek's
// web-search declaration to `deepseek-v4-pro`, but the fork rewrites
// DeepSeek Flash's `web_search` tool to `deepseek_web_search` in the request
// body and must keep routing it server-side.
describe('DeepSeek Flash built-in web search', () => {
  it('routes deepseek-flash server-side on the Responses endpoint', () => {
    const flash = model('deepseek-flash')
    expect(isBuiltinWebSearchAvailable(flash, deepseekProvider, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(true)
    expect(
      resolveWebToolRoutes(flash, deepseekProvider, {
        webSearchEnabled: true,
        clientSearchAvailable: true,
        clientFetchAvailable: false,
        modelToolsPreferred: true,
        endpointType: ENDPOINT_TYPE.OPENAI_RESPONSES
      })
    ).toMatchObject({ webSearch: 'server' })
  })

  it('keeps non-Responses endpoints and unrelated DeepSeek models unchanged', () => {
    expect(
      isBuiltinWebSearchAvailable(model('deepseek-flash'), deepseekProvider, ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS)
    ).toBe(false)
    expect(
      isBuiltinWebSearchAvailable(model('deepseek-v4-pro'), deepseekProvider, ENDPOINT_TYPE.OPENAI_RESPONSES)
    ).toBe(true)
    expect(isBuiltinWebSearchAvailable(model('deepseek-chat'), deepseekProvider, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(
      false
    )
  })

  it('does not apply the local override to other providers', () => {
    const other = {
      id: 'other',
      serverTools: [{ id: SERVER_TOOL.WEB_SEARCH, modelScope: 'model-dependent' }]
    } as unknown as Provider
    expect(isBuiltinWebSearchAvailable(model('deepseek-flash'), other, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(false)
  })
})
