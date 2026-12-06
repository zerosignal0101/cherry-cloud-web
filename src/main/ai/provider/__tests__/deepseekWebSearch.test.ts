import { describe, expect, it } from 'vitest'

import { rewriteDeepSeekWebSearchBody } from '../deepseekWebSearch'

const json = (body: BodyInit | null | undefined) => JSON.parse(String(body))

describe('rewriteDeepSeekWebSearchBody', () => {
  it('swaps the OpenAI web_search tool for the server pair on the Flash line', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }])
  })

  it('drops every function tool so the request matches the official chat demo', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [
          { type: 'web_search' },
          { type: 'function', name: 'web_fetch' },
          { type: 'function', name: 'fs_read' },
          { type: 'function', name: 'mcp__kb__search' }
        ]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }])
  })

  it('does not declare deepseek_read_url twice', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        tools: [
          { type: 'deepseek_read_url' },
          { type: 'web_search' },
          { type: 'function', name: 'web_fetch' },
          { type: 'function', name: 'web_fetch' }
        ]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'deepseek_read_url' }, { type: 'deepseek_web_search' }])
  })

  it('drops the client [cite:ID] contract the server tools cannot satisfy', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-flash',
        instructions: '<citations>Copy ids from tool results.</citations>\n\n<current-date>2026-12-06</current-date>',
        tools: [{ type: 'web_search' }]
      })
    )

    expect(json(body).instructions).toBe('<current-date>2026-12-06</current-date>')
  })

  it('keeps the native web_search tool on deepseek-v4-pro, where the API runs it', () => {
    const body = JSON.stringify({
      model: 'deepseek-v4-pro',
      tools: [{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
    })
    expect(rewriteDeepSeekWebSearchBody(body)).toBe(body)
  })

  it('still drops the client [cite:ID] contract on deepseek-v4-pro', () => {
    const body = rewriteDeepSeekWebSearchBody(
      JSON.stringify({
        model: 'deepseek-v4-pro',
        instructions: '<citations>Copy ids.</citations>\n\n<current-date>2026-12-06</current-date>',
        tools: [{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }]
      })
    )

    expect(json(body).tools).toEqual([{ type: 'web_search' }, { type: 'function', name: 'web_fetch' }])
    expect(json(body).instructions).toBe('<current-date>2026-12-06</current-date>')
  })

  it('leaves instructions alone when no server search tool is declared', () => {
    const body = JSON.stringify({
      model: 'deepseek-flash',
      instructions: '<citations>Copy ids.</citations>',
      tools: [{ type: 'function', name: 'web_fetch' }]
    })
    expect(rewriteDeepSeekWebSearchBody(body)).toBe(body)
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
