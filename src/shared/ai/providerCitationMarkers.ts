/**
 * Provider-native web search returns its citations as `url_citation` annotations
 * covering a span of the answer (currently DeepSeek's Responses endpoint). The
 * chat layer renders citations from inline `[N]` markers, so this module turns
 * the annotations into those markers at the end of each cited span.
 *
 * The numbering mirrors `resolveMessageCitations` in the renderer: unique URLs
 * in first-appearance order, 1-based. Source parts are emitted in the same
 * order, so the injected `[N]` resolves to the matching source badge.
 *
 * DeepSeek also sometimes authors its own `【cite:N】` / `[citation:N]` markers
 * inline (the degraded path that skips annotations). Those numbers are model
 * bookkeeping that the app cannot map back to a URL, so they are removed
 * whenever annotations are present; without annotations the renderer strips
 * them when they resolve to nothing.
 */

import type { CherryMessagePart } from '@shared/data/types/message'

type CitationAnnotation = {
  type?: unknown
  url?: unknown
  start_index?: unknown
  end_index?: unknown
}

const DEEPSEEK_MARKER = /【cite:[\w-]+】/g
const CHAT_DEMO_MARKER = /\[citation:[\w-]+\]/g

/** Rewrite DeepSeek's own inline citation spellings into the app's `[cite:n]` form. */
export function normalizeProviderCitationMarks(content: string): string {
  return content.replace(/【cite:([\w-]+)】/g, '[cite:$1]').replace(/\[citation:([\w-]+)\]/g, '[cite:$1]')
}

/** Remove citations the model authored itself; the provider annotations are authoritative. */
export function stripProviderCitationMarks(content: string): string {
  return content.replace(DEEPSEEK_MARKER, '').replace(CHAT_DEMO_MARKER, '')
}

function readUrlAnnotations(part: CherryMessagePart): Array<{ url: string; end?: number }> {
  if (part.type !== 'text') return []
  const metadata = part.providerMetadata as Record<string, unknown> | undefined
  const openai = metadata?.openai as Record<string, unknown> | undefined
  const annotations = openai?.annotations
  if (!Array.isArray(annotations)) return []

  const result: Array<{ url: string; end?: number }> = []
  for (const value of annotations as CitationAnnotation[]) {
    if (!value || value.type !== 'url_citation' || typeof value.url !== 'string' || value.url.length === 0) continue
    result.push({ url: value.url, end: typeof value.end_index === 'number' ? value.end_index : undefined })
  }
  return result
}

/** `providerMetadata` only exists on the model-produced part kinds, not `step-start`. */
function readProviderMetadata(part: CherryMessagePart): Record<string, unknown> | undefined {
  return (part as { providerMetadata?: Record<string, unknown> }).providerMetadata
}

function hasAppliedMarkers(part: CherryMessagePart): boolean {
  const cherry = readProviderMetadata(part)?.cherry as Record<string, unknown> | undefined
  return cherry?.providerCitationMarkers === true
}

function markApplied(part: CherryMessagePart): CherryMessagePart {
  const metadata = readProviderMetadata(part) ?? {}
  const cherry = metadata.cherry as Record<string, unknown> | undefined
  return {
    ...part,
    providerMetadata: { ...metadata, cherry: { ...cherry, providerCitationMarkers: true } }
  } as CherryMessagePart
}

/** Full-width terminators only: an ASCII `.` may be a decimal point or an abbreviation. */
const TERMINATORS = new Set(['。', '！', '？'])
const CLOSERS = new Set(['”', '’', '」', '』', '）', ')', '】', '》'])

/**
 * DeepSeek ends a cited span before its closing terminator (`…入口）` then `。`).
 * The official chat demo appends the badge after the cited block, i.e. after the
 * punctuation, so shift the marker past a terminator and any closing quote.
 */
function placeAfterSentenceEnd(codePoints: readonly string[], end: number): number {
  let at = end
  while (at < codePoints.length && TERMINATORS.has(codePoints[at])) {
    at += 1
    while (at < codePoints.length && CLOSERS.has(codePoints[at])) at += 1
  }
  return at
}

/**
 * Insert `[N]` markers at each annotation's `end_index` (Unicode code point) and
 * drop the model-authored citation spellings. Parts without annotations are
 * left untouched so the renderer can still resolve ordinary `[cite:id]` marks.
 */
export function applyProviderCitationMarkers(parts: readonly CherryMessagePart[]): CherryMessagePart[] {
  const numbersByUrl = new Map<string, number>()
  for (const part of parts) {
    for (const annotation of readUrlAnnotations(part)) {
      if (!numbersByUrl.has(annotation.url)) numbersByUrl.set(annotation.url, numbersByUrl.size + 1)
    }
  }
  if (numbersByUrl.size === 0) return [...parts]

  return parts.map((part) => {
    if (part.type !== 'text' || hasAppliedMarkers(part)) return part
    const annotations = readUrlAnnotations(part)
    const text = typeof part.text === 'string' ? part.text : ''

    if (annotations.length === 0) {
      // Annotations exist elsewhere in the message: the model's own markers are
      // not trustworthy, so strip them here too.
      return text.includes('【cite:') || text.includes('[citation:')
        ? ({ ...part, text: stripProviderCitationMarks(text) } as CherryMessagePart)
        : part
    }

    const codePoints = Array.from(text)
    const offsets = new Array<number>(codePoints.length + 1)
    let offset = 0
    for (let i = 0; i < codePoints.length; i += 1) {
      offsets[i] = offset
      offset += codePoints[i].length
    }
    offsets[codePoints.length] = offset

    const markersByEnd = new Map<number, number[]>()
    for (const annotation of annotations) {
      if (annotation.end === undefined) continue
      const number = numbersByUrl.get(annotation.url)
      if (number === undefined) continue
      const end = placeAfterSentenceEnd(codePoints, Math.min(Math.max(annotation.end, 0), codePoints.length))
      const numbers = markersByEnd.get(end) ?? []
      if (!numbers.includes(number)) numbers.push(number)
      markersByEnd.set(end, numbers)
    }

    let marked = text
    for (const [end, numbers] of [...markersByEnd].sort((a, b) => b[0] - a[0])) {
      const at = offsets[end]
      marked = `${marked.slice(0, at)}${numbers.map((number) => `[${number}]`).join('')}${marked.slice(at)}`
    }

    return markApplied({ ...part, text: stripProviderCitationMarks(marked) } as CherryMessagePart)
  })
}
