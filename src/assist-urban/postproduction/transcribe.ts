/** Optional, key-gated transcription seam.
 *
 *  Reuses the existing `/api/groq/transcribe` endpoint; when the deployment has
 *  no GROQ_API_KEY the endpoint answers 503 and this adapter returns `null`.
 *  The pipeline treats a missing transcript as a declared absence, not as an
 *  error, and never invents words. */

import type { Lang } from './types.js'

export const TRANSCRIBE_ENDPOINT = '/api/groq/transcribe'
export const TRANSCRIBE_MAX_BYTES = 12 * 1024 * 1024

export async function transcribeAudio(
  blob: Blob,
  lang: Lang,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (blob.size === 0 || blob.size > TRANSCRIBE_MAX_BYTES) return null
  const response = await fetchImpl(TRANSCRIBE_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'audio/webm',
      'x-audio-language': lang,
    },
    body: blob,
  })
  if (response.status === 503) return null
  if (!response.ok) throw new Error(`transcription failed (${response.status})`)
  const body = await response.json() as { text?: unknown }
  return typeof body.text === 'string' && body.text.trim() ? body.text : null
}
