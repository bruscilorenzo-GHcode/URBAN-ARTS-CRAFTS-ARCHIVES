import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  publishUtterance,
  toStoryPayload,
} from '../src/assist-urban/postproduction/publish'
import {
  enqueueJob,
  processQueue,
} from '../src/assist-urban/postproduction/controller'
import { loadQueue } from '../src/assist-urban/postproduction/queue'
import { memorySourceStore } from '../src/assist-urban/postproduction/source-store'
import type { PipelineDeps } from '../src/assist-urban/postproduction/pipeline'
import type { MediaUtterance } from '../src/assist-urban/postproduction/types'
import { uploadFile } from '../src/assist-urban/media-upload'
import { publishStory } from '../src/assist-urban/story'
import { chunksFor, kindOf, validateMediaFile } from '../netlify/functions/lib/media.js'
import { memoryStorage } from './fixtures/postproduction'

const T0 = '2026-11-16T12:00:00.000Z'
const MEDIA_ID = 'c'.repeat(18)
const CONSENT = { geo_mode: 'grid' as const, allow_dispatch: true }

function utterance(patch: Partial<MediaUtterance> = {}): MediaUtterance {
  return {
    id: 'pp_0123456789abcdef',
    text: 'La piazza vista dal porto',
    media: [{ id: MEDIA_ID, kind: 'image', size: 2048 }],
    geo: { source: 'exif', index: 'gr_r8_45.5110_-73.5990', res: 8, confidence: 0.6 },
    provenance: {
      originalNameKeptLocal: true,
      capturedAt: '2026-11-16T12:34:56',
      mediaIds: [MEDIA_ID],
      textSources: [{ mediaId: MEDIA_ID, origin: 'caption', chars: 25 }],
    },
    privacy: { piiScrubbed: true, scrubbedTerms: 0 },
    lang: 'it',
    state: 'ready',
    steps: [],
    ...patch,
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('publish seam', () => {
  it('builds a single /api/story payload with an anonymised cell and no coordinates', () => {
    const payload = toStoryPayload(utterance(), { dz: 'scicli', consent: CONSENT })
    expect(payload.note).toEqual({
      text: 'La piazza vista dal porto',
      lang: 'it',
      dz: 'scicli',
      ts: '2026-11-16T12:34:56',
      media: [{ id: MEDIA_ID, kind: 'image', size: 2048 }],
      geo_index: { index: 'gr_r8_45.5110_-73.5990', res: 8 },
    })
    const blob = JSON.stringify(payload)
    expect(blob).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
    expect(payload.consent).toBe(CONSENT)
  })

  it('drops the cell when consent does not allow geolocation', () => {
    const payload = toStoryPayload(utterance(), {
      dz: 'scicli',
      consent: { geo_mode: 'none', allow_dispatch: true },
    })
    expect(payload.note.geo_index).toBeUndefined()
  })

  it('rejects empty text, non-ready utterances, invalid dz, missing consent and bad ids', () => {
    expect(() => toStoryPayload(utterance({ text: '   ' }), { dz: 'scicli', consent: CONSENT })).toThrow(/text required/)
    expect(() => toStoryPayload(utterance({ state: 'queued' }), { dz: 'scicli', consent: CONSENT })).toThrow(/not ready/)
    expect(() => toStoryPayload(utterance(), { dz: '../x', consent: CONSENT })).toThrow(/dz required/)
    expect(() => toStoryPayload(utterance(), { dz: 'scicli', consent: { geo_mode: 'grid', allow_dispatch: false } }))
      .toThrow(/consent/)
    expect(() => toStoryPayload(utterance({ media: [{ id: 'real-name.jpg', kind: 'image', size: 1 }] }), { dz: 'scicli', consent: CONSENT }))
      .toThrow(/opaque/)
  })

  it('makes exactly one call to the existing story endpoint', async () => {
    const fetcher = vi.fn(async () => json(200, { story: { id: 'st_1' }, editToken: 'token' }))
    const result = await publishUtterance(utterance(), { dz: 'scicli', consent: CONSENT }, fetcher as unknown as typeof fetch)
    expect(result).toEqual({ story: { id: 'st_1' }, editToken: 'token' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/story')
    expect(init.method).toBe('POST')
  })

  it('accepts a pre-computed grid cell in the existing story pipeline', async () => {
    const out = await publishStory({
      text: 'La piazza',
      dz: 'scicli',
      geo_index: { index: 'gr_r8_45.5110_-73.5990', res: 8 },
    }, { geo_mode: 'grid', allow_dispatch: true })
    expect(out.story.geo).toEqual({ index: 'gr_r8_45.5110_-73.5990', res: 8 })
    expect(JSON.stringify(out)).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)

    const denied = await publishStory({
      text: 'La piazza',
      dz: 'scicli',
      geo_index: { index: 'gr_r8_45.5110_-73.5990', res: 8 },
    }, { geo_mode: 'none', allow_dispatch: true })
    expect(denied.story.geo).toBeNull()

    const invalid = await publishStory({
      text: 'La piazza',
      dz: 'scicli',
      geo_index: { index: 'place-with-person-name', res: 8 },
    }, { geo_mode: 'grid', allow_dispatch: true })
    expect(invalid.story.geo).toBeNull()
  })
})

describe('fixture end-to-end · upload → ready → publish payload', () => {
  it('uploads the source, completes every step and publishes once', async () => {
    const sourceText = 'La strada non è sicura. Contatta 514-555-0123.'
    const blob = new Blob([sourceText], { type: 'text/plain' })
    const storage = memoryStorage()
    const sources = memorySourceStore()

    const storyBodies: string[] = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/story') {
        storyBodies.push(String(init?.body))
        return json(200, { story: { id: 'st_e2e' }, editToken: 'token-e2e' })
      }
      if (url === '/api/media-upload') {
        const headers = new Headers(init?.headers)
        if ((headers.get('content-type') ?? '').includes('application/json')) {
          const body = JSON.parse(String(init?.body)) as { init: { size: number } }
          return json(200, { id: MEDIA_ID, chunks: chunksFor(body.init.size) })
        }
        return json(200, { done: true })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetcher)

    const job = await enqueueJob({
      consent: CONSENT,
      source: { kind: 'text', size: blob.size, contentType: 'text/plain' },
      lang: 'it',
      caption: 'Nota del volontario',
    }, blob, { storage, sourceStore: sources, now: () => T0 })
    expect(loadQueue(storage).map((candidate) => candidate.id)).toEqual([job.id])

    const deps: PipelineDeps = {
      upload: (uploadBlob, _contentType, context) => uploadFile(uploadBlob, context.onProgress, {
        ...(context.resume ? { id: context.resume.id } : {}),
        onChunk: (session) => context.onSession({
          id: session.id,
          chunks: session.chunks,
          received: session.received,
        }),
      }),
      readSource: async (id) => {
        const stored = await sources.get(id)
        return stored ? { blob: stored.blob, contentType: stored.contentType } : null
      },
      transcribe: null,
      now: () => T0,
    }

    const results = await processQueue(deps, { storage, sourceStore: sources, now: () => T0 })
    const ready = results.find((candidate) => candidate.id === job.id)!
    expect(ready.state).toBe('ready')
    expect(ready.steps.map((step) => step.status)).toEqual(['ready', 'ready', 'ready', 'ready', 'ready', 'ready'])
    expect(ready.utterance?.text).toContain('La strada non è sicura')
    expect(ready.utterance?.text).toContain('Nota del volontario')
    expect(ready.utterance?.text).not.toContain('514-555-0123')
    expect(ready.utterance?.media[0]?.id).toBe(MEDIA_ID)

    const published = await publishUtterance(
      ready.utterance!,
      { dz: 'scicli', consent: CONSENT },
      fetcher as unknown as typeof fetch,
    )
    expect(published.editToken).toBe('token-e2e')
    expect(storyBodies).toHaveLength(1)
    const payload = JSON.parse(storyBodies[0]!) as {
      note: { text: string, media: { id: string }[], geo_index?: unknown, dz: string }
    }
    expect(payload.note.dz).toBe('scicli')
    expect(payload.note.text).not.toContain('514-555-0123')
    expect(payload.note.media[0]?.id).toBe(MEDIA_ID)
    expect(payload.note.geo_index).toBeUndefined()
    expect(storyBodies[0]).not.toMatch(/"(?:lat|lon|latitude|longitude)"\s*:/)
  })
})

describe('media types accepted as documents', () => {
  it('accepts PDFs as opaque documents without pretending to extract their text', () => {
    expect(kindOf('application/pdf')).toBe('text')
    expect(validateMediaFile('application/pdf', 1024).ok).toBe(true)
    expect(validateMediaFile('application/zip', 1024).ok).toBe(false)
  })
})
