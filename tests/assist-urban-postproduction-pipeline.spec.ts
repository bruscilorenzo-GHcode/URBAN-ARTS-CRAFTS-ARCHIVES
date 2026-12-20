import { describe, expect, it } from 'vitest'
import {
  createJob,
} from '../src/assist-urban/postproduction/queue'
import {
  runJob,
  type PipelineDeps,
  type UploadContext,
  type UploadedMedia,
} from '../src/assist-urban/postproduction/pipeline'
import type { MediaKind, PostproductionJob } from '../src/assist-urban/postproduction/types'
import { makePng, makePngWithExif } from './fixtures/postproduction'

const T0 = '2026-11-16T12:00:00.000Z'
const MEDIA_ID = 'a'.repeat(18)
const CONSENT = { geo_mode: 'grid' as const, allow_dispatch: true }

function makeJob(kind: MediaKind, size: number, contentType: string, patch: Partial<PostproductionJob> = {}): PostproductionJob {
  return {
    ...createJob({ consent: CONSENT, source: { kind, size, contentType } }, T0),
    ...patch,
  }
}

function fakeUpload(kind: MediaKind, onResume?: (resume: UploadContext['resume']) => void) {
  return async (blob: Blob, _contentType: string, context: UploadContext): Promise<UploadedMedia> => {
    onResume?.(context.resume)
    context.onProgress(40)
    context.onSession({ id: MEDIA_ID, chunks: 1, received: [0] })
    return { id: MEDIA_ID, kind, size: blob.size }
  }
}

function deps(blob: Blob, contentType: string, patch: Partial<PipelineDeps> = {}): PipelineDeps {
  return {
    upload: fakeUpload('text'),
    readSource: async () => ({ blob, contentType }),
    transcribe: null,
    now: () => T0,
    ...patch,
  }
}

function step(job: PostproductionJob, name: string) {
  return job.steps.find((candidate) => candidate.name === name)
}

describe('post-production pipeline · consent gate', () => {
  it('refuses to upload anything without dispatch consent', async () => {
    let uploads = 0
    const blob = new Blob(['ciao'], { type: 'text/plain' })
    const job = makeJob('text', blob.size, 'text/plain', {
      consent: { geo_mode: 'none', allow_dispatch: false },
    })
    const result = await runJob(job, deps(blob, 'text/plain', {
      upload: async () => { uploads += 1; return { id: MEDIA_ID, kind: 'text', size: blob.size } },
    }))
    expect(uploads).toBe(0)
    expect(result.state).toBe('failed')
    expect(result.error).toMatchObject({ code: 'consent_required', retryable: false })
    expect(step(result, 'upload')?.status).toBe('queued')
  })

  it('refuses an unsupported consent policy version', async () => {
    const blob = new Blob(['ciao'], { type: 'text/plain' })
    const job = makeJob('text', blob.size, 'text/plain', {
      consent: { geo_mode: 'grid', allow_dispatch: true, policy_version: '0.0.1' },
    })
    const result = await runJob(job, deps(blob, 'text/plain'))
    expect(result.state).toBe('failed')
    expect(result.error?.code).toBe('consent_required')
  })

  it('refuses an unknown geo mode', async () => {
    const blob = new Blob(['ciao'], { type: 'text/plain' })
    const job = makeJob('text', blob.size, 'text/plain', {
      consent: { geo_mode: 'bogus' as 'grid', allow_dispatch: true },
    })
    const result = await runJob(job, deps(blob, 'text/plain'))
    expect(result.state).toBe('failed')
    expect(result.error?.message).toMatch(/unknown geo_mode/)
  })
})

describe('post-production pipeline · deterministic steps', () => {
  it('turns a text document into a ready, scrubbed utterance with provenance', async () => {
    const text = 'La strada non è sicura per chi va in bici, non ci sono piste.\n\nChiama 514-555-0123 oppure mario@example.com'
    const blob = new Blob([text], { type: 'text/plain' })
    const job = makeJob('text', blob.size, 'text/plain', { caption: 'Aggiunta del volontario' })
    const result = await runJob(job, deps(blob, 'text/plain'))

    expect(result.state).toBe('ready')
    expect(result.utterance?.text).toContain('La strada non è sicura')
    expect(result.utterance?.text).toContain('Aggiunta del volontario')
    expect(result.utterance?.text).not.toContain('514-555-0123')
    expect(result.utterance?.text).not.toContain('mario@example.com')
    expect(result.utterance?.privacy.scrubbedTerms).toBeGreaterThan(0)
    expect(result.utterance?.provenance.textSources.map((source) => source.origin)).toEqual(['document', 'caption'])
    expect(result.utterance?.provenance.originalNameKeptLocal).toBe(true)
    expect(result.utterance?.media[0]).toMatchObject({ id: MEDIA_ID, kind: 'text', size: blob.size })
    expect(result.utterance?.geo).toEqual({ source: 'none', index: null, res: null, confidence: 0 })
    expect(result.utterance?.lang).toBe('it')
    expect(result.steps.every((record) => record.status === 'ready')).toBe(true)
    expect(result.steps.every((record) => record.finishedAt)).toBe(true)
    expect(step(result, 'draft')?.detail).toMatch(/PII redactions/)
    expect(step(result, 'upload')?.progress).toBe(40)
    expect(result.utterance?.steps).toEqual(result.steps)
  })

  it('declares EXIF geolocation and reads image metadata', async () => {
    const bytes = makePngWithExif({ lat: 45.5083333, lon: -73.6 })
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'image/png' })
    const job = makeJob('image', blob.size, 'image/png', { caption: 'La piazza vista dal porto' })
    const result = await runJob(job, deps(blob, 'image/png', { upload: fakeUpload('image') }))

    expect(result.state).toBe('ready')
    const produced = result.utterance
    if (!produced) throw new Error('expected an utterance')
    expect(produced.geo.source).toBe('exif')
    expect(produced.geo).toMatchObject({ res: 8, confidence: 0.6 })
    if (produced.geo.source === 'none') throw new Error('expected exif geo')
    expect(produced.geo.index).toMatch(/^gr_r8_/)
    expect(produced.media[0]?.meta).toMatchObject({ width: 1920, height: 1080, lang: 'it' })
    expect(produced.provenance.capturedAt).toBe('2026-11-16T12:34:56')
    const serialised = JSON.stringify(produced)
    expect(serialised).not.toContain('45.5083333')
    expect(serialised).not.toContain('-73.6')
    expect(serialised).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
  })

  it('uses an explicit pin and honours geo consent', async () => {
    const blob = new Blob([makePng(800, 600) as unknown as BlobPart], { type: 'image/png' })
    const pinned = await runJob(
      makeJob('image', blob.size, 'image/png', {
        caption: 'Il molo',
        geoPin: { lat: 38.1168, lon: 13.3616 },
        consent: { geo_mode: 'grid', allow_dispatch: true, geo_resolution: 7 },
      }),
      deps(blob, 'image/png', { upload: fakeUpload('image') }),
    )
    expect(pinned.utterance?.geo).toMatchObject({ source: 'pin', res: 7, confidence: 0.9 })

    const denied = await runJob(
      makeJob('image', blob.size, 'image/png', {
        caption: 'Il molo',
        geoPin: { lat: 38.1168, lon: 13.3616 },
        consent: { geo_mode: 'none', allow_dispatch: true },
      }),
      deps(blob, 'image/png', { upload: fakeUpload('image') }),
    )
    expect(denied.utterance?.geo).toEqual({ source: 'none', index: null, res: null, confidence: 0 })
  })

  it('ignores EXIF for third-party material', async () => {
    const bytes = makePngWithExif({ lat: 45.5, lon: -73.6 })
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'image/png' })
    const result = await runJob(
      makeJob('image', blob.size, 'image/png', { caption: 'Foto d\'archivio', ownMaterial: false }),
      deps(blob, 'image/png', { upload: fakeUpload('image') }),
    )
    expect(result.utterance?.geo.source).toBe('none')
    expect(result.utterance?.provenance.capturedAt).toBeUndefined()
  })

  it('records an unavailable transcription seam as an absence, not a failure', async () => {
    const blob = new Blob([new Uint8Array(32)], { type: 'audio/webm' })
    const job = makeJob('audio', blob.size, 'audio/webm', {
      caption: 'Nota vocale dal mercato',
      source: { kind: 'audio', size: blob.size, contentType: 'audio/webm', durationMs: 42_000 },
    })
    const result = await runJob(job, deps(blob, 'audio/webm', {
      upload: fakeUpload('audio'),
      transcribe: async () => null,
    }))
    expect(result.state).toBe('ready')
    expect(step(result, 'normalize')?.detail).toMatch(/unavailable/)
    expect(result.utterance?.text).toBe('Nota vocale dal mercato')
    expect(result.utterance?.media[0]?.meta).toMatchObject({ durationMs: 42_000 })
  })

  it('retries a transcription failure with backoff, then succeeds', async () => {
    const blob = new Blob([new Uint8Array(32)], { type: 'audio/webm' })
    const job = makeJob('audio', blob.size, 'audio/webm', { lang: 'it' })
    const failed = await runJob(job, deps(blob, 'audio/webm', {
      upload: fakeUpload('audio'),
      transcribe: async () => { throw new Error('network down') },
    }))
    expect(failed.state).toBe('queued')
    expect(failed.error).toMatchObject({ code: 'transcription_failed', retryable: true })
    expect(failed.nextAttemptAt).toBe(new Date(Date.parse(T0) + 1_000).toISOString())

    const later = failed.nextAttemptAt!
    const resumed = await runJob(failed, deps(blob, 'audio/webm', {
      upload: fakeUpload('audio'),
      transcribe: async () => 'trascrizione disponibile',
      now: () => later,
    }))
    expect(resumed.state).toBe('ready')
    expect(resumed.utterance?.text).toBe('trascrizione disponibile')
    expect(resumed.utterance?.provenance.textSources[0]).toMatchObject({ origin: 'transcript' })
  })

  it('resumes a persisted chunk session on the next attempt', async () => {
    const blob = new Blob([makePng(10, 10) as unknown as BlobPart], { type: 'image/png' })
    const session = { id: 'b'.repeat(18), chunks: 3, received: [0, 1] }
    let resumedWith: UploadContext['resume']
    const result = await runJob(
      makeJob('image', blob.size, 'image/png', { caption: 'x', uploadSession: session }),
      deps(blob, 'image/png', { upload: fakeUpload('image', (resume) => { resumedWith = resume }) }),
    )
    expect(resumedWith).toEqual(session)
    expect(result.state).toBe('ready')
    expect(result.uploadSession).toEqual({ id: MEDIA_ID, chunks: 1, received: [0] })
  })

  it('requeues with backoff when the source bytes are missing', async () => {
    const job = makeJob('text', 10, 'text/plain')
    const result = await runJob(job, deps(new Blob(['x']), 'text/plain', {
      readSource: async () => null,
    }))
    expect(result.state).toBe('queued')
    expect(result.error).toMatchObject({ code: 'source_unavailable', retryable: true })
  })
})
