/** Publish seam: one utterance → one call to the existing `/api/story`.
 *
 *  The payload carries only the anonymised grid cell (`geo_index`), never
 *  exact coordinates, so even the EXIF-derived location stays on the device.
 *  Media are referenced by their opaque ids. */

import { validateConsent, type Consent } from '../pipeline/consent.js'
import type { MediaUtterance } from './types.js'

export const STORY_ENDPOINT = '/api/story'
const MEDIA_ID = /^[a-f0-9]{18}$/

export interface PublishOptions {
  dz: string
  consent: Consent
}

export interface StoryNotePayload {
  text: string
  lang: MediaUtterance['lang']
  dz: string
  ts?: string
  media: { id: string, kind: string, size: number }[]
  geo_index?: { index: string, res: number }
}

export interface PublishPayload {
  note: StoryNotePayload
  consent: Consent
}

export interface PublishResponse {
  story: Record<string, unknown>
  editToken?: string
  integrity?: unknown
}

export function toStoryPayload(utterance: MediaUtterance, options: PublishOptions): PublishPayload {
  if (!utterance.text.trim()) throw new Error('utterance text required: add a caption before publishing')
  if (utterance.state !== 'ready') throw new Error('utterance is not ready')
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(options.dz)) throw new Error('valid dz required')
  const decision = validateConsent(false, options.consent)
  if (!decision.accepted) throw new Error(decision.reason)
  if (utterance.media.length === 0) throw new Error('utterance has no media')
  for (const media of utterance.media) {
    if (!MEDIA_ID.test(media.id)) throw new Error('media ids must be opaque upload ids')
    if (!Number.isFinite(media.size) || media.size < 0) throw new Error('media size invalid')
  }
  const capturedAt = utterance.provenance.capturedAt
  const geoAllowed = options.consent.geo_mode === 'grid' || options.consent.geo_mode === 'exact'
  return {
    note: {
      text: utterance.text,
      lang: utterance.lang,
      dz: options.dz,
      ...(capturedAt ? { ts: capturedAt } : {}),
      media: utterance.media.map((media) => ({ id: media.id, kind: media.kind, size: media.size })),
      ...(geoAllowed && utterance.geo.source !== 'none'
        ? { geo_index: { index: utterance.geo.index, res: utterance.geo.res } }
        : {}),
    },
    consent: options.consent,
  }
}

export async function publishUtterance(
  utterance: MediaUtterance,
  options: PublishOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<PublishResponse> {
  const payload = toStoryPayload(utterance, options)
  const response = await fetchImpl(STORY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`publish failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`)
  }
  return await response.json() as PublishResponse
}
