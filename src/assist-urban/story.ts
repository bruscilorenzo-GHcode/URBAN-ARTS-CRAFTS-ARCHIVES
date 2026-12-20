/** Pure urban storytelling submission: consent gate -> PII scrub -> geo
 *  obfuscation -> publication record. No triage, no LLM, no routing: the
 *  platform publishes multimedia stories pinned on the urban map.
 *
 *  Media live on Netlify Blobs under opaque ids (see media-upload); the
 *  original filename never reaches the server. Exact coordinates never leave
 *  the consent gate: only an anonymised cell index may be published. */

import { validateConsent, type Consent } from './pipeline/consent.js'
import { obfuscatePoint, pseudonym, scrubText, textHash } from './pipeline/pii.js'
import { MAX_STORY_THEMES, normalizeStoryTheme } from './story-themes.js'

export interface MediaRef {
  id: string
  kind: 'image' | 'video' | 'audio' | 'text'
  size: number
  /** Optional comparative timeline label (e.g. "1975", "today"). */
  timeline?: string
  /** Optional caption shown under the media in the comparative strip. */
  caption?: string
}

/** Translations live in a separate field: the citizen's original text is
 *  never rewritten. Keys are BCP-47 language codes used by the UI detail. */
export type StoryTranslationLang = 'it' | 'en' | 'ar'
export type StoryTranslations = Partial<Record<StoryTranslationLang, string>>
export type TranslationReview = 'reviewed' | 'unreviewed'
export type StoryTranslationStatus = Partial<Record<StoryTranslationLang, TranslationReview>>

export interface StoryInput {
  note_id?: string
  text?: string
  ts?: string
  lang?: string
  lat?: number | null
  lon?: number | null
  /** A pre-computed anonymised deg-grid cell. Used by clients that must keep
   *  exact coordinates on the device (e.g. EXIF-derived geolocation). */
  geo_index?: { index: string, res: number }
  /** The Dramaturgical Zone (campaign) the story belongs to. */
  dz?: string | null
  /** Optional sub-area / neighbourhood / place label chosen by the author. */
  area?: string | null
  /** Optional chapter/book section label (base filter for book corpora). */
  chapter?: string | null
  /** Group these media as a comparison of different timelines. */
  comparative?: boolean
  media?: MediaRef[]
  /** Optional translations; kept separate from `text`. */
  translations?: Partial<Record<StoryTranslationLang, unknown>> | null
  /** Review state of each translation (e.g. EN/AR not reviewed by curator). */
  translations_status?: Partial<Record<StoryTranslationLang, unknown>> | null
  /** Dominant themes entered by the narrator (suggested ids or free text). */
  themes?: unknown
}

export interface PublishedStory {
  id: string
  author_pseudonym: string
  text: string
  text_hash: string
  lang: string
  ts: string
  geo: { index: string, res: number } | null
  /** The Dramaturgical Zone (campaign) the story belongs to. */
  dz: string | null
  /** Optional sub-area / neighbourhood / place label chosen by the author. */
  area?: string
  /** Optional chapter/book section label (base filter for book corpora). */
  chapter?: string
  comparative: boolean
  media: MediaRef[]
  scrubbed_terms: number
  translations?: StoryTranslations
  translations_status?: StoryTranslationStatus
  /** Dominant themes entered by the narrator, used by archive filters. */
  themes?: string[]
}

export interface StoryResult {
  story: PublishedStory
  integrity: { pii_scrubbed: true, geo_mode: 'grid' | 'none', scrubbed_terms: number }
}

const MAX_TEXT = 4000
const KINDS = new Set(['image', 'video', 'audio', 'text'])

export async function publishStory(noteRaw: unknown, consentRaw: unknown): Promise<StoryResult> {
  const note = (noteRaw ?? {}) as StoryInput
  const consent = (consentRaw ?? {}) as Consent
  if (typeof note.text !== 'string' || note.text.trim().length === 0) {
    throw new Error('story text required')
  }
  const hasCoords = typeof note.lat === 'number' && typeof note.lon === 'number'
  const decision = validateConsent(hasCoords, { ...consent, allow_dispatch: true })
  if (!decision.accepted) throw new Error(decision.reason)

  const { text, removed } = scrubText(note.text.slice(0, MAX_TEXT))
  let scrubbed = removed
  const media: MediaRef[] = Array.isArray(note.media)
    ? note.media
      .filter((m) => m && typeof m.id === 'string' && /^[a-f0-9]{18}$/.test(m.id)
        && KINDS.has(String(m.kind)) && Number.isFinite(m.size) && m.size >= 0)
      .slice(0, 12)
      .map((m) => {
        const timelineRaw = typeof m.timeline === 'string' ? m.timeline.slice(0, 120) : ''
        const timelineScrub = timelineRaw.trim() ? scrubText(timelineRaw) : null
        if (timelineScrub) scrubbed += timelineScrub.removed
        const timeline = timelineScrub?.text.trim().slice(0, 40) || undefined
        const captionRaw = typeof m.caption === 'string' ? m.caption.slice(0, 200) : ''
        const captionScrub = captionRaw.trim() ? scrubText(captionRaw) : null
        if (captionScrub) scrubbed += captionScrub.removed
        const caption = captionScrub?.text.trim().slice(0, 80) || undefined
        return {
          id: m.id,
          kind: m.kind,
          size: Math.min(m.size, 50 * 1024 * 1024),
          ...(timeline ? { timeline } : {}),
          ...(caption ? { caption } : {}),
        }
      })
    : []
  const total = media.reduce((n, m) => n + m.size, 0)
  if (total > 50 * 1024 * 1024) throw new Error('media budget exceeded (50 MB)')

  const comparative = note.comparative === true
  if (comparative) {
    if (media.length < 2) throw new Error('comparative stories need at least 2 media items')
    const timelines = new Set(media.map((m) => (m.timeline ?? '').toLowerCase()).filter(Boolean))
    if (timelines.size < 2) throw new Error('comparative stories need at least 2 different timelines')
  }

  const id = 'st_' + randomHex(8)
  const ts = typeof note.ts === 'string' ? note.ts : new Date().toISOString()
  const lang = ['en', 'fr', 'it'].includes(note.lang ?? '') ? note.lang! : 'it'
  const dz = typeof note.dz === 'string' && /^[a-z0-9][a-z0-9_-]{1,63}$/.test(note.dz) ? note.dz : null
  const cleanTranslations = sanitizeTranslations(note.translations)
  scrubbed += cleanTranslations.removed
  const translationStatus = sanitizeTranslationStatus(note.translations_status)
  const themes: string[] = []
  if (Array.isArray(note.themes)) {
    for (const raw of note.themes.slice(0, 24)) {
      if (typeof raw !== 'string') continue
      const cleanTheme = scrubText(raw.trim().replace(/\s+/g, ' ').slice(0, 120))
      scrubbed += cleanTheme.removed
      const normalized = normalizeStoryTheme(cleanTheme.text)
      if (!normalized) continue
      if (themes.some((theme) => theme.toLowerCase() === normalized.toLowerCase())) continue
      themes.push(normalized)
      if (themes.length >= MAX_STORY_THEMES) break
    }
  }
  let area: string | undefined
  if (typeof note.area === 'string' && note.area.trim()) {
    const cleanArea = scrubText(note.area.trim().replace(/\s+/g, ' ').slice(0, 120))
    scrubbed += cleanArea.removed
    area = cleanArea.text.replace(/\s+/g, ' ').trim().slice(0, 80) || undefined
  }
  let chapter: string | undefined
  if (typeof note.chapter === 'string' && note.chapter.trim()) {
    const cleanChapter = scrubText(note.chapter.trim().replace(/\s+/g, ' ').slice(0, 120))
    scrubbed += cleanChapter.removed
    chapter = cleanChapter.text.replace(/\s+/g, ' ').trim().slice(0, 100) || undefined
  }

  let geo: PublishedStory['geo'] = null
  if (decision.geoModeDispatch === 'grid' && hasCoords) {
    const ob = obfuscatePoint(note.lat!, note.lon!, consent.geo_resolution ?? 8)
    geo = { index: ob.index, res: consent.geo_resolution ?? 8 }
  } else if ((consent.geo_mode === 'grid' || consent.geo_mode === 'exact') && note.geo_index) {
    geo = validGeoIndex(note.geo_index)
  }

  const story: PublishedStory = {
    id,
    author_pseudonym: await pseudonym(note.note_id || id),
    text,
    text_hash: await textHash(text),
    lang,
    ts,
    geo,
    dz,
    ...(area ? { area } : {}),
    ...(chapter ? { chapter } : {}),
    ...(themes.length > 0 ? { themes } : {}),
    comparative,
    media,
    scrubbed_terms: scrubbed,
    ...(Object.keys(cleanTranslations.value).length > 0 ? { translations: cleanTranslations.value } : {}),
    ...(Object.keys(translationStatus).length > 0 ? { translations_status: translationStatus } : {}),
  }
  if (JSON.stringify(story).match(/"(?:lat|lon|latitude|longitude)"\s*:/)) {
    throw new Error('coordinate-like keys must never be published')
  }
  return { story, integrity: { pii_scrubbed: true, geo_mode: geo ? 'grid' : 'none', scrubbed_terms: scrubbed } }
}

const TRANSLATION_LANGS: StoryTranslationLang[] = ['it', 'en', 'ar']

function sanitizeTranslationStatus(raw: StoryInput['translations_status']): StoryTranslationStatus {
  const out: StoryTranslationStatus = {}
  if (!raw || typeof raw !== 'object') return out
  for (const language of TRANSLATION_LANGS) {
    const value = (raw as Partial<Record<StoryTranslationLang, unknown>>)[language]
    if (value === 'reviewed' || value === 'unreviewed') out[language] = value
  }
  return out
}

function sanitizeTranslations(raw: StoryInput['translations']): { value: StoryTranslations; removed: number } {
  const value: StoryTranslations = {}
  if (!raw || typeof raw !== 'object') return { value, removed: 0 }
  let removed = 0
  for (const language of TRANSLATION_LANGS) {
    const candidate = (raw as Partial<Record<StoryTranslationLang, unknown>>)[language]
    if (typeof candidate !== 'string') continue
    const trimmed = candidate.trim()
    if (!trimmed) continue
    const scrubbed = scrubText(trimmed.slice(0, MAX_TEXT))
    removed += scrubbed.removed
    if (scrubbed.text.trim()) value[language] = scrubbed.text
  }
  return { value, removed }
}

function randomHex(n: number): string {
  const b = new Uint8Array(n)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** Accept only a canonical deg-grid cell produced by `obfuscatePoint`; the
 *  resolution is taken from the index itself so the two cannot disagree. */
function validGeoIndex(raw: { index?: unknown, res?: unknown }): { index: string, res: number } | null {
  if (!raw || typeof raw.index !== 'string') return null
  const match = raw.index.match(/^gr_r([5-9])_(-?\d{1,3}\.\d{4})_(-?\d{1,3}\.\d{4})$/)
  if (!match) return null
  const lat = Number(match[2])
  const lon = Number(match[3])
  if (Math.abs(lat) > 90.01 || Math.abs(lon) > 180.01) return null
  return { index: raw.index, res: Number(match[1]) }
}
