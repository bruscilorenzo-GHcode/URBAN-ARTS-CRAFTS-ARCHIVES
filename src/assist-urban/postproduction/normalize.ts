/** Deterministic text normalisation and draft assembly.
 *
 *  Nothing here paraphrases, translates or completes the citizen's words:
 *  whitespace is normalised, everything else is copied verbatim. The draft is
 *  assembled only from explicit sources (document text, transcript, caption)
 *  and every included segment keeps the id of the media it came from. */

import type { TextSource } from './types.js'

export const MAX_UTTERANCE_TEXT = Number.POSITIVE_INFINITY

export function normalizeText(input: string): string {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface DraftPart {
  mediaId: string
  origin: 'transcript' | 'document' | 'caption'
  text: string
}

export interface Draft {
  text: string
  sources: TextSource[]
  truncated: boolean
}

/** Joins the available text sources in priority order, keeping provenance.
 *  An empty result is legitimate: the utterance is then not publishable until
 *  the uploader adds a caption, and nothing is invented to fill the gap. */
export function deriveDraftText(parts: DraftPart[], maxChars = MAX_UTTERANCE_TEXT): Draft {
  const sources: TextSource[] = []
  let text = ''
  let truncated = false
  for (const part of parts) {
    const clean = normalizeText(part.text)
    if (!clean) continue
    const separator = text ? '\n\n' : ''
    const remaining = maxChars - text.length - separator.length
    if (remaining <= 0) { truncated = true; break }
    const body = safeSlice(clean, remaining)
    if (!body) { truncated = true; break }
    text += separator + body
    sources.push({ mediaId: part.mediaId, origin: part.origin, chars: body.length })
    if (body.length < clean.length) { truncated = true; break }
  }
  return { text, sources, truncated }
}

function safeSlice(text: string, max: number): string {
  if (text.length <= max) return text
  let end = max
  const code = text.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end -= 1
  return text.slice(0, end)
}

/** Reads document text from text/* and JSON. PDFs are accepted as documents
 *  but are not parsed here (no text extraction without a decoder dependency):
 *  they contribute a media reference, not invented words. */
export function decodeDocumentText(
  bytes: Uint8Array,
  contentType: string,
  maxBytes = 128 * 1024,
): string | null {
  const type = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (!type.startsWith('text/') && type !== 'application/json') return null
  const slice = bytes.subarray(0, maxBytes)
  return normalizeText(new TextDecoder('utf-8', { fatal: false }).decode(slice))
}
