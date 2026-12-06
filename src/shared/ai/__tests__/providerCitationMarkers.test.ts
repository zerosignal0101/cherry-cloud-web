import { describe, expect, it } from 'vitest'

import type { CherryMessagePart } from '@shared/data/types/message'

import {
  applyProviderCitationMarkers,
  normalizeProviderCitationMarks,
  stripProviderCitationMarks
} from '../providerCitationMarkers'

const textPart = (text: string, annotations?: Array<Record<string, unknown>>): CherryMessagePart =>
  ({
    type: 'text',
    text,
    ...(annotations ? { providerMetadata: { openai: { annotations } } } : {})
  }) as CherryMessagePart

const citation = (url: string, end: number, start = 0) => ({
  type: 'url_citation',
  url,
  start_index: start,
  end_index: end
})

describe('applyProviderCitationMarkers', () => {
  it('inserts `[N]` at each annotation end in first-appearance order', () => {
    const parts = [textPart('甲。乙。丙。', [citation('https://a.example', 2), citation('https://b.example', 4)])]

    expect((applyProviderCitationMarkers(parts)[0] as { text: string }).text).toBe('甲。[1]乙。[2]丙。')
  })

  it('places the marker after the terminator when the span ends just before it', () => {
    const parts = [textPart('事实一。事实二', [citation('https://a.example', 3)])]

    expect((applyProviderCitationMarkers(parts)[0] as { text: string }).text).toBe('事实一。[1]事实二')
  })

  it('chains and deduplicates sources that end at the same position', () => {
    const parts = [
      textPart('同一句。', [
        citation('https://a.example', 4),
        citation('https://b.example', 4),
        citation('https://a.example', 4)
      ])
    ]

    expect((applyProviderCitationMarkers(parts)[0] as { text: string }).text).toBe('同一句。[1][2]')
  })

  it('counts annotation indices in Unicode code points', () => {
    const parts = [textPart('你好😀世界。', [citation('https://a.example', 3)])]

    expect((applyProviderCitationMarkers(parts)[0] as { text: string }).text).toBe('你好😀[1]世界。')
  })

  it('drops the model-authored DeepSeek markers when annotations are present', () => {
    const parts = [textPart('事实一。事实二【cite:9】', [citation('https://a.example', 4)])]

    expect((applyProviderCitationMarkers(parts)[0] as { text: string }).text).toBe('事实一。[1]事实二')
  })

  it('leaves text without annotations untouched', () => {
    const part = textPart('事实一【cite:9】')
    expect(applyProviderCitationMarkers([part])[0]).toBe(part)
  })

  it('is idempotent for the same parts', () => {
    const parts = [textPart('甲。乙。', [citation('https://a.example', 2)])]
    const once = applyProviderCitationMarkers(parts)
    const twice = applyProviderCitationMarkers(once)
    expect((twice[0] as { text: string }).text).toBe('甲。[1]乙。')
  })
})

describe('provider marker spellings', () => {
  it('normalizes both spellings to the app marker', () => {
    expect(normalizeProviderCitationMarks('甲【cite:3】乙[citation:4]')).toBe('甲[cite:3]乙[cite:4]')
  })

  it('strips both spellings', () => {
    expect(stripProviderCitationMarks('甲【cite:3】乙[citation:4]')).toBe('甲乙')
  })
})
