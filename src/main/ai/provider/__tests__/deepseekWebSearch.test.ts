import { describe, expect, it } from 'vitest'

import { ENDPOINT_TYPE } from '@shared/data/types/model'

import { makeModel } from '../../__tests__/fixtures/model'
import { makeProvider } from '../../__tests__/fixtures/provider'
import { rewriteDeepSeekWebSearchBody, usesDeepSeekServerWebTools } from '../deepseekWebSearch'

const json = (body: BodyInit | null | undefined) => JSON.parse(String(body))

describe('rewriteDeepSeekWebSearchBody', () => {
  it('swaps the OpenAI web_search tool for the server pair on the Flash line', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'deepseek_read_url' }, { type: 'deepseek_web_search' }])
  })

  it('only replaces web_fetch and leaves other function tools alone', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [
          { type: 'web_search' },
          { type: 'function', name: 'web_fetch' },
          { type: 'function', name: 'fs_read' },
          { type: 'function', name: 'mcp__kb__search' },
          { type: 'function', name: 'kb_search' }
        ]
      })
    )

    expect(json(body).tools).toEqual([
      { type: 'deepseek_read_url' },
      { type: 'deepseek_web_search' },
      { type: 'function', name: 'fs_read' },
      { type: 'function', name: 'mcp__kb__search' },
      { type: 'function', name: 'kb_search' }
    ])
  })

  it('does not declare deepseek_read_url or deepseek_web_search twice', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [
          { type: 'deepseek_read_url' },
          { type: 'deepseek_web_search' },
          { type: 'web_search' },
          { type: 'function', name: 'web_fetch' },
          { type: 'function', name: 'web_fetch' }
        ]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'deepseek_read_url' }, { type: 'deepseek_web_search' }])
  })

  it('keeps deepseek_read_url as a baseline when search is off', () => {
    const withoutTools = rewriteDeepSeekWebSearchBody(
      JSON.stringify({ model: 'deepseek-flash', instructions: 'helpful' }),
      { ensureReadUrl: true }
    )
    expect(json(withoutTools).tools).toEqual([{ type: 'deepseek_read_url' }])

    const withFunctions = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [{ type: 'function', name: 'fs_read' }]
      }),
      { ensureReadUrl: true }
    )
    expect(json(withFunctions).tools).toEqual([{ type: 'deepseek_read_url' }, { type: 'function', name: 'fs_read' }])
  })

  it('leaves the tools prefix stable when search is toggled on', () => {
    const off = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [{ type: 'function', name: 'fs_read' }]
      }),
      { ensureReadUrl: true }
    )
    const on = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [{ type: 'function', name: 'fs_read' }, { type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
      }),
      { ensureReadUrl: true }
    )

    expect(json(on).tools).toEqual([
      { type: 'deepseek_read_url' },
      { type: 'deepseek_web_search' },
      { type: 'function', name: 'fs_read' }
    ])
    expect(json(off).tools).toEqual([{ type: 'deepseek_read_url' }, { type: 'function', name: 'fs_read' }])
  })

  it('keeps the native web_search tool on deepseek-v4-pro, where the API runs it', () => {
    const body = JSON.stringify({
      model: 'deepseek-v4-pro',
      tools: [{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
    })
    expect(rewriteDeepSeekWebSearchBody(body, { ensureReadUrl: true })).toBe(body)
  })

  it('leaves bodies without a server web tool untouched', () => {
    const body = JSON.stringify({ model: 'deepseek-flash', tools: [{ type: 'function', name: 'web_fetch' }] })
    expect(rewriteDeepSeekWebSearchBody(body)).toBe(body)
  })

  it('passes non-JSON bodies through unchanged', () => {
    const body = new FormData()
    expect(rewriteDeepSeekWebSearchBody(body)).toBe(body)
    expect(rewriteDeepSeekWebSearchBody('not json')).toBe('not json')
  })
})

describe('usesDeepSeekServerWebTools', () => {
  const deepseek = makeProvider({ id: 'deepseek', presetProviderId: 'deepseek' })

  it('matches DeepSeek Flash on the Responses endpoint only', () => {
    const flash = makeModel({ providerId: 'deepseek', apiModelId: 'deepseek-flash', name: 'deepseek-flash' })
    expect(usesDeepSeekServerWebTools(flash, deepseek, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(true)
    expect(usesDeepSeekServerWebTools(flash, deepseek, ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS)).toBe(false)
    expect(usesDeepSeekServerWebTools(flash, deepseek, ENDPOINT_TYPE.ANTHROPIC_MESSAGES)).toBe(false)
  })

  it('excludes deepseek-v4-pro, which runs the native web_search tool', () => {
    const pro = makeModel({ providerId: 'deepseek', apiModelId: 'deepseek-v4-pro', name: 'deepseek-v4-pro' })
    expect(usesDeepSeekServerWebTools(pro, deepseek, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(false)
  })

  it('excludes other providers even with a DeepSeek-shaped model id', () => {
    const flash = makeModel({ providerId: 'openai', apiModelId: 'deepseek-flash', name: 'deepseek-flash' })
    const other = makeProvider({ id: 'openai', presetProviderId: 'openai' })
    expect(usesDeepSeekServerWebTools(flash, other, ENDPOINT_TYPE.OPENAI_RESPONSES)).toBe(false)
  })
})
