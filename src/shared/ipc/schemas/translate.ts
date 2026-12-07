import * as z from 'zod'

import { type TranslateLangCode, TranslateLangCodeSchema } from '@shared/data/preference/preferenceTypes'
import { FileEntryIdSchema, FileHandleSchema } from '@shared/data/types/file'
import { UniqueModelIdSchema } from '@shared/data/types/model'

import { defineRoute } from '../define'

const pdfJobInputSchema = z.strictObject({ jobId: z.uuid() })

/**
 * Translate IPC schema — an independent micro-domain (plan ruling 16). `translate.open`
 * OPENS a streaming translation and returns its `streamId`; the streamed chunks/done/error
 * keep riding the shared `ai.stream_*` events (keyed by streamId), and abort goes through
 * `ai.stream.abort` — none of that changes here. The renderer subscribes to those events
 * before calling `open`. `streamId` must be prefixed `translate:` (validated in the service).
 */
export const translateRequestSchemas = {
  'translate.open': defineRoute({
    input: z.object({
      streamId: z.string(),
      text: z.string(),
      targetLangCode: z.custom<TranslateLangCode>()
    }),
    output: z.object({ streamId: z.string() })
  }),
  'translate.pdf.start': defineRoute({
    input: pdfJobInputSchema.extend({
      /**
       * The source PDF. Uploads only exist as a file entry, so the service resolves
       * the physical path itself instead of trusting a renderer-supplied path.
       */
      source: FileHandleSchema,
      /** Display name, used for history and the translated file's name. */
      sourceName: z.string().min(1),
      sourceLangCode: z.union([z.literal('auto'), TranslateLangCodeSchema]),
      targetLangCode: TranslateLangCodeSchema.refine((code) => code !== 'unknown', {
        message: 'targetLangCode must be a concrete language, not "unknown"'
      }),
      modelId: UniqueModelIdSchema
    }),
    /**
     * The translated PDF is handed to FileManager and recorded in translate history,
     * so the renderer addresses it by entry id (`/media/:id`) rather than a host path.
     */
    output: z.strictObject({ entryId: FileEntryIdSchema, fileName: z.string().min(1) })
  }),
  'translate.pdf.cancel': defineRoute({ input: pdfJobInputSchema, output: z.void() })
}

export const PDF_TRANSLATION_PROGRESS_STAGES = [
  'checking_assets',
  'downloading_assets',
  'loading_model',
  'parsing',
  'analyzing',
  'extracting_terms',
  'translating',
  'typesetting',
  'rendering'
] as const

export type PdfTranslationProgressStage = (typeof PDF_TRANSLATION_PROGRESS_STAGES)[number]

export interface PdfTranslationProgress {
  stage: PdfTranslationProgressStage
  /** Completion within the current stage, or null when BabelDOC cannot measure it. */
  stageProgress: number | null
  /** Monotonic completion across initialization and translation, 0–100. */
  overallProgress: number
}

/** Coarse pipeline stage reported via `onStage`, distinct from the fine-grained `PdfTranslationProgressStage`. */
export type PdfTranslationStage = 'preparing' | 'downloading_assets' | 'translating'

export type TranslateEventSchemas = {
  'translate.pdf.stage': {
    jobId: string
    stage: PdfTranslationStage
  }
  'translate.pdf.progress': PdfTranslationProgress & {
    jobId: string
  }
}
