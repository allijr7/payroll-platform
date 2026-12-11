import { classifyEmailError, retryDelaySeconds } from './retry-policy.js'
import { renderEmail } from './templates.js'
import type { EmailOutboxStore } from './outbox.store.js'

export interface OutgoingEmail {
  from: string
  to: string
  subject: string
  text: string
  html: string
}

export interface EmailTransport {
  // Resolves when the email server has accepted the message; throws if it did not
  send(message: OutgoingEmail): Promise<{ messageId: string | null }>
}

export interface BatchDeps {
  store: EmailOutboxStore
  transport: EmailTransport
  config: { from: string; baseUrl: string; dailyLimit: number; batchSize: number; maxAttempts: number }
  now: () => Date
  log?: (message: string) => void
}

export interface BatchSummary {
  released: number // emails put back because an earlier worker never finished them
  claimed: number
  sent: number
  retried: number // failed for now, will be tried again
  failed: number // given up on
  skipped: number // nobody to send it to
  atDailyLimit: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000
const LOCK_SECONDS = 5 * 60 // how long one email may be "being sent" before we assume the worker died

// One round of work: send what is due, within the daily limit. Each email is dealt with on its own, so one that
// fails never holds up the others, and whatever happens is recorded against it.
export async function processBatch(deps: BatchDeps): Promise<BatchSummary> {
  const { store, config } = deps
  const log = deps.log ?? (() => {})
  const summary: BatchSummary = { released: 0, claimed: 0, sent: 0, retried: 0, failed: 0, skipped: 0, atDailyLimit: false }

  summary.released = await store.releaseStale(deps.now(), config.maxAttempts)

  // The email provider allows only so many a day. Count what has gone in the last 24 hours and leave the rest for
  // later, rather than sending them into a rejection.
  const sentRecently = await store.countSentSince(new Date(deps.now().getTime() - DAY_MS))
  const room = config.dailyLimit - sentRecently
  if (room <= 0) {
    summary.atDailyLimit = true
    return summary
  }

  const claimed = await store.claim(Math.min(config.batchSize, room), deps.now(), LOCK_SECONDS)
  summary.claimed = claimed.length

  for (const { id, attempts } of claimed) {
    const message = await store.load(id)
    if (!message) {
      await store.markSkipped(id, 'The notification this email was for no longer exists.')
      summary.skipped++
      continue
    }
    if (!message.toEmail || !message.recipientActive) {
      await store.markSkipped(id, message.toEmail ? 'The recipient\'s login is switched off.' : 'The recipient has no email address.')
      summary.skipped++
      continue
    }

    try {
      const mail = renderEmail({ ...message, baseUrl: config.baseUrl })
      const result = await deps.transport.send({ from: config.from, to: message.toEmail, subject: mail.subject, text: mail.text, html: mail.html })
      await store.markSent(id, { sentTo: message.toEmail, messageId: result.messageId, at: deps.now() })
      summary.sent++
    } catch (error) {
      const failure = classifyEmailError(error)
      if (failure.kind === 'permanent') {
        await store.markFailed(id, failure.reason)
        summary.failed++
        log(`email ${id} failed for good: ${failure.reason}`)
      } else if (attempts >= config.maxAttempts) {
        await store.markFailed(id, `Gave up after ${attempts} attempts. Last error: ${failure.reason}`)
        summary.failed++
        log(`email ${id} gave up after ${attempts} attempts: ${failure.reason}`)
      } else {
        const next = new Date(deps.now().getTime() + retryDelaySeconds(attempts) * 1000)
        await store.markRetry(id, { nextAttemptAt: next, error: failure.reason })
        summary.retried++
        log(`email ${id} will be tried again at ${next.toISOString()}: ${failure.reason}`)
      }
    }
  }
  return summary
}