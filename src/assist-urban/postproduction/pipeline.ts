/** Deterministic, inspectable post-production pipeline.
 *
 *  upload → normalize → metadata → provenance → geo → draft
 *
 *  Every step records its own status, timestamps, progress and a deterministic
 *  detail string. No generative model is involved: the only optional external
 *  step is the existing key-gated transcription seam, and a missing transcript
 *  is recorded as an absence. All produced values reference the uploaded media
 *  by opaque id; EXIF coordinates are anonymised to a grid cell before they
 *  enter the utterance. */

import { validateConsent } from '../pipeline/consent.js'
import { scrubText } from '../pipeline/pii.js'
import { uploadFile } from '../media-upload.js'
import type { Consent } from '../pipeline/consent.js'
import type {
  JobError,
  Lang,
  MediaKind,
  MediaUtterance,
  PostproductionJob,
  UploadSession,
} from './types.js'
import { parseExif } from './exif.js'
import { resolveGeo } from './geo.js'
import { buildMediaMeta } from './metadata.js'
import { decodeDocumentText, deriveDraftText, type DraftPart } from './normalize.js'
import {
  beginJob,
  completeJob,
  failJob,
  finishStep,
  isDue,
  startStep,
  stepProgress,
} from './queue.js'
import { indexedDbSourceStore, type SourceStore } from './source-store.js'
import { transcribeAudio } from './transcribe.js'

export class PipelineError extends Error {
  readonly code: string
  readonly retryable: boolean

  constructor(code: string, message: string, retryable: boolean) {
    super(message)
    this.name = 'PipelineError'
    this.code = code
    this.retryable = retryable
  }
}

/** Consent gate: no bytes leave the device without explicit dispatch consent,
 *  a known geo mode and a supported policy version. */
export function ensureConsent(consent: Consent): void {
  if (!consent || typeof consent !== 'object') {
    throw new PipelineError('consent_required', 'consent object required', false)
  }
  if (!['none', 'grid', 'exact'].includes(consent.geo_mode)) {
    throw new PipelineError('consent_required', `unknown geo_mode ${JSON.stringify(consent.geo_mode)}`, false)
  }
  const decision = validateConsent(false, consent)
  if (!decision.accepted) throw new PipelineError('consent_required', decision.reason, false)
}

export interface UploadedMedia {
  id: string
  kind: MediaKind
  size: number
}

export interface UploadContext {
  onProgress: (pct: number) => void
  onSession: (session: UploadSession) => void
  /** Existing chunked session to resume, if any. */
  resume?: UploadSession
}

export interface PipelineDeps {
  upload: (blob: Blob, contentType: string, context: UploadContext) => Promise<UploadedMedia>
  readSource: (jobId: string) => Promise<{ blob: Blob, contentType: string } | null>
  transcribe?: ((blob: Blob, lang: Lang) => Promise<string | null>) | null
  durationProbe?: ((blob: Blob, kind: MediaKind) => Promise<number | null>) | null
  now?: () => string
  onUpdate?: (job: PostproductionJob) => void | Promise<void>
}

export async function runJob(input: PostproductionJob, deps: PipelineDeps): Promise<PostproductionJob> {
  const now = deps.now ?? (() => new Date().toISOString())
  if (!isDue(input, Date.parse(now()))) return input
  let job: PostproductionJob
  try {
    job = beginJob(input, now())
  } catch {
    return input
  }
  const emit = async () => { await deps.onUpdate?.(job) }
  const persist = (next: PostproductionJob) => {
    job = next
    if (deps.onUpdate) void Promise.resolve(deps.onUpdate(next)).catch(() => undefined)
  }
  await emit()

  try {
    ensureConsent(job.consent)
    const source = await deps.readSource(job.id)
    if (!source) {
      throw new PipelineError('source_unavailable', 'source bytes are not available on this device', true)
    }
    const bytes = new Uint8Array(await source.blob.arrayBuffer())

    job = startStep(job, 'upload', now())
    await emit()
    const uploaded = await deps.upload(source.blob, source.contentType, {
      onProgress: (pct) => persist(stepProgress(job, 'upload', pct)),
      onSession: (session) => persist({ ...job, uploadSession: session }),
      ...(job.uploadSession ? { resume: job.uploadSession } : {}),
    })
    job = finishStep(job, 'upload', 'ready', now(), { detail: `${uploaded.kind} · ${uploaded.size} B` })
    await emit()

    job = startStep(job, 'normalize', now())
    await emit()
    const { transcript, detail: normalizeDetail } = await readTranscript(job, source.blob, deps)
    const documentText = decodeDocumentText(bytes, source.contentType)
    job = finishStep(job, 'normalize', 'ready', now(), { detail: normalizeDetail })
    await emit()

    const parts: DraftPart[] = []
    if (documentText) parts.push({ mediaId: uploaded.id, origin: 'document', text: documentText })
    if (transcript) parts.push({ mediaId: uploaded.id, origin: 'transcript', text: transcript })
    if (job.caption) parts.push({ mediaId: uploaded.id, origin: 'caption', text: job.caption })
    const draft = deriveDraftText(parts)

    job = startStep(job, 'metadata', now())
    await emit()
    const durationMs = await readDuration(job, source.blob, deps)
    const meta = buildMediaMeta({
      kind: job.source.kind,
      size: job.source.size,
      text: draft.text,
      declaredLang: job.lang,
      durationMs,
      bytes,
    })
    job = finishStep(job, 'metadata', 'ready', now(), {
      detail: meta.width && meta.height
        ? `${meta.width}×${meta.height} · ${meta.lang}`
        : `${meta.durationMs ?? 'unknown'} ms · ${meta.lang}`,
    })
    await emit()

    job = startStep(job, 'provenance', now())
    await emit()
    const exif = job.source.kind === 'image' ? parseExif(bytes) : null
    const capturedAt = job.ownMaterial ? exif?.capturedAt : undefined
    job = finishStep(job, 'provenance', 'ready', now(), {
      detail: capturedAt ? `capturedAt ${capturedAt}` : 'no EXIF timestamp',
    })
    await emit()

    job = startStep(job, 'geo', now())
    await emit()
    const geoSource = resolveGeo({
      exif: job.ownMaterial ? exif?.point ?? null : null,
      pin: job.geoPin ?? null,
      ownMaterial: job.ownMaterial,
      geoMode: job.consent.geo_mode,
      res: job.consent.geo_resolution,
    })
    job = finishStep(job, 'geo', 'ready', now(), {
      detail: geoSource.source === 'none' ? 'no location: geo.source=none' : `${geoSource.source} · ${geoSource.index}`,
    })
    await emit()

    job = startStep(job, 'draft', now())
    await emit()
    const scrubbed = scrubText(draft.text)
    job = finishStep(job, 'draft', 'ready', now(), {
      detail: scrubbed.text
        ? `${scrubbed.text.length} chars · ${scrubbed.removed} PII redactions`
        : 'no text source: a caption is required before publish',
    })
    await emit()

    const utterance: MediaUtterance = {
      id: job.id,
      text: scrubbed.text,
      media: [{ id: uploaded.id, kind: uploaded.kind, size: uploaded.size, meta }],
      geo: geoSource,
      provenance: {
        originalNameKeptLocal: true,
        ...(capturedAt ? { capturedAt } : {}),
        mediaIds: [uploaded.id],
        textSources: draft.sources,
      },
      privacy: { piiScrubbed: true, scrubbedTerms: scrubbed.removed },
      lang: meta.lang,
      state: 'processing',
      steps: job.steps,
    }
    job = completeJob(job, utterance, now())
    await emit()
    return job
  } catch (error) {
    job = failJob(job, toFailure(error), now())
    await emit()
    return job
  }
}

async function readTranscript(
  job: PostproductionJob,
  blob: Blob,
  deps: PipelineDeps,
): Promise<{ transcript: string | null, detail: string }> {
  if (job.source.kind !== 'audio') return { transcript: null, detail: 'not audio' }
  if (!deps.transcribe) return { transcript: null, detail: 'transcription seam not configured' }
  try {
    const transcript = await deps.transcribe(blob, job.lang)
    return {
      transcript,
      detail: transcript ? `transcript · ${transcript.length} chars` : 'transcript unavailable (key-gated seam)',
    }
  } catch (error) {
    throw new PipelineError('transcription_failed', messageOf(error), true)
  }
}

async function readDuration(
  job: PostproductionJob,
  blob: Blob,
  deps: PipelineDeps,
): Promise<number | null> {
  if (!deps.durationProbe) return job.source.durationMs ?? null
  if (job.source.kind !== 'audio' && job.source.kind !== 'video') return null
  try {
    return (await deps.durationProbe(blob, job.source.kind)) ?? job.source.durationMs ?? null
  } catch {
    return job.source.durationMs ?? null
  }
}

function toFailure(error: unknown): JobError {
  if (error instanceof PipelineError) {
    return { code: error.code, message: error.message, retryable: error.retryable }
  }
  return { code: 'pipeline_error', message: messageOf(error), retryable: true }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'post-production failure'
}

export interface DefaultDepsOptions {
  sourceStore?: SourceStore
  transcribe?: ((blob: Blob, lang: Lang) => Promise<string | null>) | null
  durationProbe?: ((blob: Blob, kind: MediaKind) => Promise<number | null>) | null
  fetchImpl?: typeof fetch
  now?: () => string
  onUpdate?: (job: PostproductionJob) => void | Promise<void>
}

/** Production wiring: existing chunked uploader, optional transcription seam,
 *  IndexedDB sources, browser duration probe. */
export function createDefaultDeps(options: DefaultDepsOptions = {}): PipelineDeps {
  const store = options.sourceStore ?? indexedDbSourceStore()
  return {
    upload: (blob, contentType, context) => {
      const typed = blob.type ? blob : new Blob([blob], { type: contentType })
      return uploadFile(typed, context.onProgress, {
        ...(context.resume ? { id: context.resume.id } : {}),
        onChunk: (session) => context.onSession({
          id: session.id,
          chunks: session.chunks,
          received: session.received,
        }),
      })
    },
    readSource: async (jobId) => {
      const stored = await store.get(jobId)
      return stored ? { blob: stored.blob, contentType: stored.contentType } : null
    },
    transcribe: options.transcribe === undefined
      ? (blob, lang) => transcribeAudio(blob, lang, options.fetchImpl ?? fetch)
      : options.transcribe,
    durationProbe: options.durationProbe === undefined ? probeMediaDuration : options.durationProbe,
    now: options.now,
    onUpdate: options.onUpdate,
  }
}

/** Browser-only duration probe; returns null rather than guessing. */
export function probeMediaDuration(blob: Blob): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const tag = blob.type.startsWith('audio/') ? 'audio' : 'video'
    const element: HTMLMediaElement = document.createElement(tag)
    let settled = false
    const finish = (value: number | null) => {
      if (settled) return
      settled = true
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
      resolve(value)
    }
    element.preload = 'metadata'
    element.onloadedmetadata = () => {
      const ms = Math.round(element.duration * 1000)
      finish(Number.isFinite(ms) && ms > 0 ? ms : null)
    }
    element.onerror = () => finish(null)
    window.setTimeout(() => finish(null), 5000)
    element.src = url
  })
}
