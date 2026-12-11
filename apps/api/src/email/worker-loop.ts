import { processBatch, type BatchDeps, type BatchSummary } from './process-batch.js'

export interface WorkerLoopDeps {
  batch: BatchDeps
  pollSeconds: number
  signal: AbortSignal
  sleep: (ms: number, signal: AbortSignal) => Promise<void>
  log: (message: string) => void
}

// Does a round of work, then another, until told to stop. When there is nothing to do it waits; when there is, it
// carries straight on. A round that goes wrong is reported and tried again after a wait: the worker itself never dies
// because one email, one network blip or one database hiccup went wrong.
export async function runWorkerLoop(deps: WorkerLoopDeps): Promise<void> {
  while (!deps.signal.aborted) {
    let summary: BatchSummary | null = null
    try {
      summary = await processBatch(deps.batch)
      if (summary.claimed > 0 || summary.released > 0) {
        deps.log(`sent ${summary.sent}, will retry ${summary.retried}, gave up on ${summary.failed}, skipped ${summary.skipped}`)
      }
      if (summary.atDailyLimit) deps.log('daily sending limit reached: the rest will wait')
    } catch (error) {
      deps.log(`the worker hit a problem and will try again: ${error instanceof Error ? error.message : String(error)}`)
    }
    // Busy: go straight round again. Idle, at the limit or in trouble: wait.
    const busy = summary !== null && summary.claimed > 0 && !summary.atDailyLimit
    if (!busy) await deps.sleep(deps.pollSeconds * 1000, deps.signal)
  }
}