/**
 * Local adaptation (Web fork) — strip relay channel tags from a model id.
 *
 * Some relay providers decorate the id they serve with billing/channel tags and
 * require that decorated string on the wire:
 *
 *   `[AIS][次][0.08][抗截断] gemini-4-neon`  →  `gemini-4-neon`
 *
 * The registry loader and every vendor/family predicate anchor their patterns at
 * the start of the id, so they must see the bare id or the model is misread as an
 * unknown custom model (no context window, no capabilities, no Gemini-4 rules).
 * Only *leading* bracket groups are removed — a trailing tag such as Claude Code's
 * `[1m]` is part of the id's meaning and is left alone.
 */

const LEADING_DECORATION_PATTERN = /^(?:(?:\[[^\[\]]*\]|【[^【】]*】)\s*)+/

/**
 * Remove leading `[...]` / `【...】` channel tags from a model id.
 *
 * Returns the input unchanged when the id carries no leading tags, or when the
 * tags are the whole id (`[1m]` must not collapse to an empty string).
 */
export function stripModelIdDecorations(modelId: string): string {
  if (!modelId) return modelId
  const stripped = modelId.replace(LEADING_DECORATION_PATTERN, '')
  return stripped.length > 0 ? stripped : modelId
}
