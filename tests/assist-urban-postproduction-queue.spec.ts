import { describe, expect, it } from 'vitest'
import {
  QUEUE_KEY,
  backoffMs,
  beginJob,
  canTransition,
  completeJob,
  createJob,
  failJob,
  finishStep,
  isDue,
  loadQueue,
  retryJob,
  saveQueue,
  startStep,
  stepProgress,
  upsertJob,
} from '../src/assist-urban/postproduction/queue'
import type { MediaUtterance, PostproductionJob } from '../src/assist-urban/postproduction/types'
import { memoryStorage } from './fixtures/postproduction'

const T0 = '2026-11-16T12:00:00.000Z'
const CONSENT = { geo_mode: 'grid' as const, allow_dispatch: true }

function newJob(): PostproductionJob {
  return createJob({
    consent: CONSENT,
    source: { kind: 'text', size: 100, contentType: 'text/plain' },
  }, T0)
}

function utteranceFor(job: PostproductionJob): MediaUtterance {
  return {
    id: job.id,
    text: 'ok',
    media: [{ id: 'a'.repeat(18), kind: 'text', size: 1 }],
    geo: { source: 'none', index: null, res: null, confidence: 0 },
    provenance: { originalNameKeptLocal: true, mediaIds: ['a'.repeat(18)], textSources: [] },
    privacy: { piiScrubbed: true, scrubbedTerms: 0 },
    lang: 'it',
    state: 'processing',
    steps: job.steps,
  }
}

describe('post-production state machine', () => {
  it('creates a queued job with six explicit steps', () => {
    const job = newJob()
    expect(job.id).toMatch(/^pp_[a-f0-9]{16}$/)
    expect(job.state).toBe('queued')
    expect(job.attempt).toBe(0)
    expect(job.steps.map((step) => step.name)).toEqual(['upload', 'normalize', 'metadata', 'provenance', 'geo', 'draft'])
    expect(job.steps.every((step) => step.status === 'queued')).toBe(true)
    expect(() => createJob({ consent: CONSENT, source: { kind: 'text', size: -1, contentType: 'text/plain' } })).toThrow(/size/)
  })

  it('walks queued → processing → ready and refuses illegal transitions', () => {
    const queued = newJob()
    const processing = beginJob(queued, T0)
    expect(processing.state).toBe('processing')
    expect(processing.attempt).toBe(1)
    const upload = startStep(processing, 'upload', T0)
    expect(upload.steps.find((step) => step.name === 'upload')?.status).toBe('processing')
    const progressed = stepProgress(upload, 'upload', 140)
    expect(progressed.steps.find((step) => step.name === 'upload')?.progress).toBe(100)
    const finished = finishStep(progressed, 'upload', 'ready', T0, { detail: 'done' })
    const ready = completeJob(finished, utteranceFor(finished), T0)
    expect(ready.state).toBe('ready')
    expect(ready.utterance?.state).toBe('ready')
    expect(ready.steps.find((step) => step.name === 'upload')?.detail).toBe('done')
    expect(ready.steps.filter((step) => step.status === 'skipped').length).toBe(5)
    expect(canTransition('ready', 'processing')).toBe(false)
    expect(() => beginJob(ready, T0)).toThrow(/invalid/)
    expect(() => completeJob(queued, utteranceFor(queued), T0)).toThrow(/invalid/)
  })

  it('retries with exponential backoff and stops at maxAttempts', () => {
    let job = newJob()
    let at = T0
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      job = beginJob(job, at)
      job = startStep(job, 'upload', at)
      job = failJob(job, { code: 'upload_failed', message: 'boom', retryable: true }, at)
      expect(job.attempt).toBe(attempt)
      if (attempt < 4) {
        expect(job.state).toBe('queued')
        expect(job.nextAttemptAt).toBe(new Date(Date.parse(at) + backoffMs(attempt)).toISOString())
        expect(isDue(job, Date.parse(at))).toBe(false)
        at = job.nextAttemptAt!
        expect(isDue(job, Date.parse(at))).toBe(true)
      } else {
        expect(job.state).toBe('failed')
        expect(job.nextAttemptAt).toBeUndefined()
      }
    }
    const manual = retryJob(job, '2026-11-16T13:00:00.000Z')
    expect(manual.state).toBe('queued')
    expect(manual.attempt).toBe(0)
    expect(manual.error).toBeUndefined()
    expect(isDue(manual, Date.parse('2026-11-16T13:00:00.000Z'))).toBe(true)
  })

  it('fails immediately on a non-retryable error', () => {
    let job = beginJob(newJob(), T0)
    job = failJob(job, { code: 'consent_required', message: 'no consent', retryable: false }, T0)
    expect(job.state).toBe('failed')
    expect(job.nextAttemptAt).toBeUndefined()
  })
})

describe('persistent queue', () => {
  it('round-trips jobs and resumes an interrupted processing job as queued', () => {
    const storage = memoryStorage()
    const job = beginJob(newJob(), T0)
    upsertJob(storage, job)
    expect(storage.data.has(QUEUE_KEY)).toBe(true)
    const loaded = loadQueue(storage)
    expect(loaded).toHaveLength(1)
    expect(loaded[0]!.id).toBe(job.id)
    expect(loaded[0]!.state).toBe('queued')
  })

  it('ignores corrupt storage and invalid records', () => {
    const storage = memoryStorage()
    storage.setItem(QUEUE_KEY, '{not json')
    expect(loadQueue(storage)).toEqual([])
    storage.setItem(QUEUE_KEY, JSON.stringify([{ id: 'nope' }, { id: 'pp_0000000000000000', state: 'queued' }]))
    expect(loadQueue(storage)).toEqual([])
    expect(loadQueue(null)).toEqual([])
  })

  it('bounds the queue to the newest jobs', () => {
    const storage = memoryStorage()
    const jobs = Array.from({ length: 60 }, (_, index) => ({
      ...newJob(),
      id: `pp_${index.toString(16).padStart(16, '0')}`,
      createdAt: new Date(Date.parse(T0) + index).toISOString(),
      updatedAt: T0,
    }))
    saveQueue(storage, jobs)
    expect(loadQueue(storage)).toHaveLength(50)
    expect(loadQueue(storage)[0]!.id).toBe(jobs[59]!.id)
  })
})
