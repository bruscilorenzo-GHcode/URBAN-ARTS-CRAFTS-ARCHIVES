/** Publish seam for document-derived stories.
 *
 *  A draft becomes the existing two-node story payload: media are uploaded
 *  first through the chunked uploader (opaque id, original filename never
 *  sent) and the note carries only the anonymised grid cell, never exact
 *  coordinates. Text is sent verbatim; the story API scrubs PII server-side. */

import { validateConsent, type Consent } from '../pipeline/consent.js'
import type { PublishedStory, StoryTranslations, StoryTranslationStatus } from '../story.js'
import type { DocumentStoryDraft } from './parse.js'
import type { ResolvedStoryGeo } from './geolocate.js'

export interface ImportedStoryDraft extends DocumentStoryDraft {
  geo: ResolvedStoryGeo
  lang: 'it' | 'en' | 'fr'
  translations?: StoryTranslations
  translationsStatus?: StoryTranslationStatus
  area?: string
}

export interface PublishImportedOptions {
  dz: string
  consent: Consent
  upload: (blob: Blob, contentType: string) => Promise<{ id: string; kind: 'image' | 'video' | 'audio' | 'text'; size: number }>
  fetchImpl?: typeof fetch
  now?: () => string
  authorRef?: string
}

export interface PublishImportedResult {
  story: PublishedStory
  editToken?: string
}

export interface ImportedStoryPayload {
  note: {
    note_id?: string
    text: string
    ts: string
    lang: 'it' | 'en' | 'fr'
    dz: string
    area?: string
    themes?: string[]
    comparative: false
    media?: { id: string; kind: string; size: number }[]
    geo_index?: { index: string; res: number }
    translations?: StoryTranslations
    translations_status?: StoryTranslationStatus
  }
  consent: Consent
}

export function toImportedStoryPayload(
  draft: ImportedStoryDraft,
  media: { id: string; kind: string; size: number }[],
  options: { dz: string; consent: Consent; now?: () => string; authorRef?: string },
): ImportedStoryPayload {
  if (!draft.text.trim()) throw new Error('story text required')
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(options.dz)) throw new Error('valid dz required')
  const decision = validateConsent(false, options.consent)
  if (!decision.accepted) throw new Error(decision.reason)
  const geoAllowed = options.consent.geo_mode === 'grid' || options.consent.geo_mode === 'exact'
  const hasGeo = geoAllowed && draft.geo.source !== 'none' && draft.geo.index && draft.geo.res !== null
  return {
    note: {
      ...(options.authorRef ? { note_id: options.authorRef } : {}),
      text: draft.text,
      ts: options.now?.() ?? new Date().toISOString(),
      lang: draft.lang,
      dz: options.dz,
      ...(draft.area?.trim() ? { area: draft.area.trim() } : {}),
      ...(draft.themes && draft.themes.length > 0 ? { themes: draft.themes } : {}),
      comparative: false,
      ...(media.length > 0 ? { media } : {}),
      ...(hasGeo ? { geo_index: { index: draft.geo.index!, res: draft.geo.res! } } : {}),
      ...(draft.translations && Object.keys(draft.translations).length > 0 ? { translations: draft.translations } : {}),
      ...(draft.translationsStatus && Object.keys(draft.translationsStatus).length > 0 ? { translations_status: draft.translationsStatus } : {}),
    },
    consent: { ...options.consent, geo_mode: options.consent.geo_mode, allow_dispatch: true },
  }
}

export async function publishDocumentStory(
  draft: ImportedStoryDraft,
  options: PublishImportedOptions,
): Promise<PublishImportedResult> {
  const media: { id: string; kind: string; size: number }[] = []
  if (draft.photo) {
    const blob = new Blob([draft.photo.bytes as unknown as BlobPart], { type: draft.photo.contentType })
    const uploaded = await options.upload(blob, draft.photo.contentType)
    media.push({ id: uploaded.id, kind: uploaded.kind, size: uploaded.size })
  }
  const payload = toImportedStoryPayload(draft, media, options)
  const fetcher = options.fetchImpl ?? fetch
  const response = await fetcher('/api/story', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`publish failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`)
  }
  const body = await response.json() as { story?: PublishedStory; editToken?: string }
  if (!body.story) throw new Error('publish failed: story missing in response')
  return { story: body.story, ...(typeof body.editToken === 'string' ? { editToken: body.editToken } : {}) }
}
