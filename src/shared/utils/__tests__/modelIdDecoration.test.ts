import { describe, expect, it } from 'vitest'

import { stripModelIdDecorations } from '@shared/utils/modelIdDecoration'

describe('stripModelIdDecorations', () => {
  it.each([
    ['[AIS][次][0.08][抗截断] gemini-4-neon', 'gemini-4-neon'],
    ['[AIS] gemini-4-carbon', 'gemini-4-carbon'],
    ['[relay]  [beta]   gemini-4-hydrogen', 'gemini-4-hydrogen'],
    ['【中转】gemini-4-neon', 'gemini-4-neon'],
    ['gemini-4-neon', 'gemini-4-neon']
  ])('strips the leading channel tags from %j', (modelId, expected) => {
    expect(stripModelIdDecorations(modelId)).toBe(expected)
  })

  it('leaves a trailing tag alone — Claude Code appends `[1m]` with meaning', () => {
    expect(stripModelIdDecorations('claude-sonnet-4-5[1m]')).toBe('claude-sonnet-4-5[1m]')
  })

  it('never collapses a tag-only id to an empty string', () => {
    expect(stripModelIdDecorations('[1m]')).toBe('[1m]')
  })

  it('returns empty input unchanged', () => {
    expect(stripModelIdDecorations('')).toBe('')
  })

  it('is idempotent', () => {
    const once = stripModelIdDecorations('[AIS][次] gemini-4-neon')
    expect(stripModelIdDecorations(once)).toBe(once)
  })
})
