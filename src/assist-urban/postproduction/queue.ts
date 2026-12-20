/** Persistent job queue and state machine.
 *
 *  States: queued → processing → ready | failed. A retryable failure returns
 *  to queued with exponential backoff; when attempts are exhausted the job
 *  stays failed until the user retries it explicitly. The queue is plain JSON
 *  in Web Storage so it survives a page reload; media bytes live separately
 *  in the source store (IndexedDB). */

import type {
  JobError,
  JobState,
  NewJobInput,
  PipelineStepName,
  PostproductionJob,
  StepStatus,
} from './types.js'

export const QUEUE_KEY = 'assist-urban.postproduction.queue.v1'
export const MAX_JOBS = 50
export const DEFAULT_MAX_ATTEMPTS = 4
export const MAX_BACKOFF_MS = 60_000
export const BASE_BACKOFF_MS = 1_000

export const STEP_ORDER: PipelineStepName[] = ['upload', 'normalize', 'metadata', 'provenance', 'geo', 'draft']

export interface QueueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const TRANSITIONS: Record<JobState, JobState[]> = {
  queued: ['processing'],
  processing: ['ready', 'failed', 'queued'],
  ready: [],
  failed: ['queued'],
}

export function canTransition(from: JobState, to: JobState): boolean {
  return TRANSITIONS[from].includes(to)
}

function assertTransition(from: JobState, to: JobState): void {
  if (!canTransition(from, to)) throw new Error(`invalid job transition ${from} → ${to}`)
}

export function makeJobId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return `pp_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function freshSteps() {
  return STEP_ORDER.map((name) => ({ name, status: 'queued' as StepStatus }))
}export function createJob(input: NewJobInput, now = new Date().toISOString()): PostproductionJob {
  if (!input.source || typeof input.source.contentType !== 'string' || !input.source.contentType) {
    throw new Error('source contentType required')
  }
  if (!Number.isFinite(input.source.size) || input.source.size < 0) throw new Error('source size invalid')
  const maxAttempts = Math.max(1, Math.min(10, Math.floor(input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS)))
  return {
    id: makeJobId(),
    state: 'queued',
    attempt: 0,
    maxAttempts,
    createdAt: now,
    updatedAt: now,
    steps: freshSteps(),
    lang: input.lang ?? 'it',
    consent: input.consent,
    source: input.source,
    ...(input.caption ? { caption: input.caption } : {}),
    ownMaterial: input.ownMaterial !== false,
    geoPin: input.geoPin ?? null,
  }
}

export function beginJob(job: PostproductionJob, now = new Date().toISOString()): PostproductionJob {
  assertTransition(job.state, 'processing')
  return {
    ...job,
    state: 'processing',
    attempt: job.attempt + 1,
    updatedAt: now,
    nextAttemptAt: undefined,
    error: undefined,
    steps: freshSteps(),
  }
}

export function startStep(
  job: PostproductionJob,
  name: PipelineStepName,
  now = new Date().toISOString(),
): PostproductionJob {
  if (job.state !== 'processing') throw new Error('steps require a processing job')
  return {
    ...job,
    updatedAt: now,
    steps: job.steps.map((step) => step.name === name
      ? { name: step.name, status: 'processing', startedAt: now }
      : step),
  }
}

export function finishStep(
  job: PostproductionJob,
  name: PipelineStepName,
  status: Extract<StepStatus, 'ready' | 'failed' | 'skipped'>,
  now = new Date().toISOString(),
  patch: { detail?: string, error?: string } = {},
): PostproductionJob {
  if (job.state !== 'processing') throw new Error('steps require a processing job')
  return {
    ...job,
    updatedAt: now,
    steps: job.steps.map((step) => step.name === name
      ? {
          ...step,
          status,
          finishedAt: now,
          ...(patch.detail ? { detail: patch.detail } : {}),
          ...(patch.error ? { error: patch.error } : {}),
        }
      : step),
  }
}

export function stepProgress(
  job: PostproductionJob,
  name: PipelineStepName,
  progress: number,
): PostproductionJob {
  const bounded = Math.max(0, Math.min(100, Math.round(progress)))
  return {
    ...job,
    steps: job.steps.map((step) => step.name === name ? { ...step, progress: bounded } : step),
  }
}

export function completeJob(
  job: PostproductionJob,
  utterance: PostproductionJob['utterance'],
  now = new Date().toISOString(),
): PostproductionJob {
  assertTransition(job.state, 'ready')
  if (!utterance) throw new Error('utterance required')
  const steps = job.steps.map((step) => step.status === 'ready' || step.status === 'skipped'
    ? step
    : { ...step, status: 'skipped' as StepStatus, finishedAt: now })
  return {
    ...job,
    state: 'ready',
    updatedAt: now,
    error: undefined,
    nextAttemptAt: undefined,
    steps,
    utterance: { ...utterance, state: 'ready', steps },
  }
}

export function backoffMs(attempt: number): number {
  const exponent = Math.max(0, Math.floor(attempt) - 1)
  return Math.min(BASE_BACKOFF_MS * 2 ** exponent, MAX_BACKOFF_MS)
}

export function failJob(
  job: PostproductionJob,
  error: JobError,
  now = new Date().toISOString(),
): PostproductionJob {
  const steps = job.steps.map((step) => step.status === 'processing'
    ? { ...step, status: 'failed' as StepStatus, finishedAt: now, error: error.message }
    : step)
  const retry = error.retryable && job.attempt < job.maxAttempts
  if (retry) assertTransition(job.state, 'queued')
  else assertTransition(job.state, 'failed')
  const at = new Date(now)
  return {
    ...job,
    state: retry ? 'queued' : 'failed',
    updatedAt: now,
    error,
    steps,
    nextAttemptAt: retry ? new Date(at.getTime() + backoffMs(job.attempt)).toISOString() : undefined,
    utterance: undefined,
  }
}

/** Manual retry: resets the attempt budget and makes the job immediately due. */
export function retryJob(job: PostproductionJob, now = new Date().toISOString()): PostproductionJob {
  assertTransition(job.state, 'queued')
  return {
    ...job,
    state: 'queued',
    attempt: 0,
    updatedAt: now,
    nextAttemptAt: now,
    error: undefined,
    steps: freshSteps(),
    utterance: undefined,
  }
}

export function isDue(job: PostproductionJob, nowMs = Date.now()): boolean {
  if (job.state !== 'queued') return false
  if (!job.nextAttemptAt) return true
  const due = Date.parse(job.nextAttemptAt)
  return Number.isNaN(due) || due <= nowMs
}

export function loadQueue(storage: QueueStorage | null | undefined): PostproductionJob[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(QUEUE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((entry) => normalizeStoredJob(entry))
      .filter((job): job is PostproductionJob => job !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_JOBS)
  } catch {
    return []
  }
}

export function saveQueue(storage: QueueStorage | null | undefined, jobs: PostproductionJob[]): void {
  if (!storage) return
  try {
    const newestFirst = [...jobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_JOBS)
    storage.setItem(QUEUE_KEY, JSON.stringify(newestFirst))
  } catch {
    // Quota or private mode: the in-memory queue still works for this session.
  }
}

export function upsertJob(
  storage: QueueStorage | null | undefined,
  job: PostproductionJob,
): PostproductionJob[] {
  const jobs = [job, ...loadQueue(storage).filter((existing) => existing.id !== job.id)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_JOBS)
  saveQueue(storage, jobs)
  return jobs
}

export function removeJob(storage: QueueStorage | null | undefined, id: string): PostproductionJob[] {
  const jobs = loadQueue(storage).filter((job) => job.id !== id)
  saveQueue(storage, jobs)
  return jobs
}

function normalizeStoredJob(value: unknown): PostproductionJob | null {
  if (!value || typeof value !== 'object') return null
  const job = value as Partial<PostproductionJob>
  if (typeof job.id !== 'string' || !/^pp_[a-f0-9]{16}$/.test(job.id)) return null
  if (!['queued', 'processing', 'ready', 'failed'].includes(job.state ?? '')) return null
  if (!job.consent || typeof job.consent !== 'object') return null
  if (!job.source || typeof job.source !== 'object') return null
  if (!Array.isArray(job.steps)) return null
  if (typeof job.createdAt !== 'string' || typeof job.updatedAt !== 'string') return null
  // A job that was processing when the tab closed is resumable.
  const state: JobState = job.state === 'processing' ? 'queued' : job.state as JobState
  return {
    ...(job as PostproductionJob),
    state,
    attempt: Number.isFinite(job.attempt) ? Number(job.attempt) : 0,
    maxAttempts: Number.isFinite(job.maxAttempts) ? Number(job.maxAttempts) : DEFAULT_MAX_ATTEMPTS,
    steps: STEP_ORDER.map((name) => {
      const found = (job.steps as PostproductionJob['steps']).find((step) => step && step.name === name)
      return found ? { ...found, name } : { name, status: 'queued' as StepStatus }
    }),
    lang: job.lang === 'en' || job.lang === 'fr' ? job.lang : 'it',
    ownMaterial: job.ownMaterial !== false,
  }
}

export { freshSteps }
