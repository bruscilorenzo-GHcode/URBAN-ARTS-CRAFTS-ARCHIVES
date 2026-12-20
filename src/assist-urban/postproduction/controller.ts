/** Facade that ties the persistent queue, the local source store and the
 *  pipeline together. A UI only calls these functions: enqueue (persists the
 *  source and the job), process (runs every due job, persisting each update),
 *  retry, remove. */

import { createJob, isDue, loadQueue, removeJob, retryJob, upsertJob, type QueueStorage } from './queue.js'
import { indexedDbSourceStore, type SourceStore } from './source-store.js'
import { runJob, type PipelineDeps } from './pipeline.js'
import type { NewJobInput, PostproductionJob } from './types.js'

export interface QueueOptions {
  storage?: QueueStorage | null
  sourceStore?: SourceStore
  now?: () => string
}

export async function enqueueJob(
  input: NewJobInput,
  blob: Blob,
  options: QueueOptions = {},
): Promise<PostproductionJob> {
  const now = options.now?.() ?? new Date().toISOString()
  const job = createJob(input, now)
  await (options.sourceStore ?? indexedDbSourceStore()).put(job.id, blob, input.source.contentType)
  upsertJob(options.storage ?? null, job)
  return job
}

/** Runs every queued job that is due, sequentially, persisting each state
 *  transition. A job that was processing during a reload is loaded as queued
 *  and resumes from its persisted upload session. */
export async function processQueue(deps: PipelineDeps, options: QueueOptions = {}): Promise<PostproductionJob[]> {
  const now = options.now ?? (() => new Date().toISOString())
  const jobs = loadQueue(options.storage ?? null)
  const results: PostproductionJob[] = []
  for (const job of jobs) {
    if (!isDue(job, Date.parse(now()))) {
      results.push(job)
      continue
    }
    const result = await runJob(job, {
      ...deps,
      now,
      onUpdate: async (updated) => {
        upsertJob(options.storage ?? null, updated)
        await deps.onUpdate?.(updated)
      },
    })
    upsertJob(options.storage ?? null, result)
    results.push(result)
  }
  return results
}

export function getJob(id: string, options: QueueOptions = {}): PostproductionJob | null {
  return loadQueue(options.storage ?? null).find((job) => job.id === id) ?? null
}

export async function retryAndRun(
  id: string,
  deps: PipelineDeps,
  options: QueueOptions = {},
): Promise<PostproductionJob | null> {
  const now = options.now ?? (() => new Date().toISOString())
  const job = getJob(id, options)
  if (!job || job.state !== 'failed') return job
  const queued = retryJob(job, now())
  upsertJob(options.storage ?? null, queued)
  const result = await runJob(queued, {
    ...deps,
    now,
    onUpdate: async (updated) => {
      upsertJob(options.storage ?? null, updated)
      await deps.onUpdate?.(updated)
    },
  })
  upsertJob(options.storage ?? null, result)
  return result
}

export async function removeQueueJob(
  id: string,
  options: QueueOptions = {},
): Promise<void> {
  removeJob(options.storage ?? null, id)
  await (options.sourceStore ?? indexedDbSourceStore()).delete(id)
}
