/** Types for the automatic media post-production pipeline.
 *
 *  A job turns one uploaded source (audio, video, image, text/PDF document)
 *  into a `MediaUtterance`: deterministic text, metadata, an explicit
 *  geolocation declaration and provenance. Exact coordinates are never part
 *  of the produced record — only an anonymised deg-grid index. */

import type { Consent } from '../pipeline/consent.js'

export type JobState = 'queued' | 'processing' | 'ready' | 'failed'

export type PipelineStepName = 'upload' | 'normalize' | 'metadata' | 'provenance' | 'geo' | 'draft'

export type StepStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'skipped'

export type MediaKind = 'image' | 'video' | 'audio' | 'text'

export type Lang = 'it' | 'en' | 'fr'

export interface StepRecord {
  name: PipelineStepName
  status: StepStatus
  startedAt?: string
  finishedAt?: string
  /** 0–100 while a step is running (chunk upload progress). */
  progress?: number
  /** Deterministic note for inspection (e.g. "transcript unavailable"). */
  detail?: string
  error?: string
}

/** The produced location declaration. `source: 'none'` is explicit: the
 *  pipeline never infers a place, it only declares what it actually knows. */
export type UtteranceGeo =
  | { source: 'exif' | 'pin', index: string, res: number, confidence: number }
  | { source: 'none', index: null, res: null, confidence: 0 }

export interface MediaMeta {
  kind: MediaKind
  size: number
  width?: number
  height?: number
  durationMs?: number | null
  lang: Lang
}

export interface TextSource {
  mediaId: string
  origin: 'transcript' | 'document' | 'caption'
  chars: number
}

export interface UtteranceMedia {
  id: string
  kind: MediaKind
  size: number
  meta?: MediaMeta
}

export interface MediaUtterance {
  id: string
  text: string
  media: UtteranceMedia[]
  geo: UtteranceGeo
  provenance: {
    originalNameKeptLocal: true
    capturedAt?: string
    mediaIds: string[]
    textSources: TextSource[]
  }
  privacy: { piiScrubbed: true, scrubbedTerms: number }
  lang: Lang
  state: JobState
  steps: StepRecord[]
}

export interface JobSource {
  kind: MediaKind
  size: number
  contentType: string
  /** Duration is supplied by the runtime probe (HTMLMediaElement); the
   *  pipeline never guesses it. */
  durationMs?: number | null
}

export interface JobError {
  code: string
  message: string
  retryable: boolean
}

export interface NewJobInput {
  lang?: Lang
  consent: Consent
  source: JobSource
  /** Uploader-authored caption: an explicit human text source, never generated. */
  caption?: string
  /** EXIF GPS is honoured only for the volunteer's own material. */
  ownMaterial?: boolean
  /** Explicit map pin picked by the uploader (exact point, local only). */
  geoPin?: { lat: number, lon: number } | null
  maxAttempts?: number
}

export interface UploadSession {
  id: string
  chunks: number
  received: number[]
}

export interface PostproductionJob {
  id: string
  state: JobState
  attempt: number
  maxAttempts: number
  createdAt: string
  updatedAt: string
  nextAttemptAt?: string
  error?: JobError
  steps: StepRecord[]
  lang: Lang
  consent: Consent
  source: JobSource
  caption?: string
  ownMaterial: boolean
  /** Kept on the device only; the utterance stores the anonymised cell. */
  geoPin?: { lat: number, lon: number } | null
  /** Chunked upload session, persisted so a retry/reload resumes it. */
  uploadSession?: UploadSession
  utterance?: MediaUtterance
}
