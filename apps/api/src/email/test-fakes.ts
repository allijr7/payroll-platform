import type { EmailOutboxStore, OutboxMessage } from './outbox.store.js'
import type { EmailTransport, OutgoingEmail } from './process-batch.js'

type Status = 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'SKIPPED'
export interface FakeRow {
  id: string
  status: Status
  attempts: number
  nextAttemptAt: Date
  lockedUntil: Date | null
  lastError: string | null
  sentTo: string | null
  sentAt: Date | null
  messageId: string | null
  message: OutboxMessage | null
}

export const message = (overrides: Partial<OutboxMessage> = {}): OutboxMessage => ({
  toEmail: 'wanjiru@acme.test', recipientActive: true, recipientName: 'Wanjiru', organizationName: 'UrbanLink Logistics Ltd',
  kind: 'PAYSLIP_READY', period: '2026-10', runId: '0199a000-0000-7000-8000-0000000000f1', employeeId: '0199a000-0000-7000-8000-0000000000e1', ...overrides,
})

// An outbox held in memory that behaves like the real one: claims are exclusive, results only count while an email is
// still marked as being sent, and stale claims can be put back.
export class FakeStore implements EmailOutboxStore {
  rows: FakeRow[] = []
  private counter = 0
  add(msg: OutboxMessage | null = message(), when: Date): FakeRow {
    const row: FakeRow = { id: `mail-${++this.counter}`, status: 'PENDING', attempts: 0, nextAttemptAt: when, lockedUntil: null, lastError: null, sentTo: null, sentAt: null, messageId: null, message: msg }
    this.rows.push(row)
    return row
  }
  get(id: string) { return this.rows.find((r) => r.id === id)! }
  async releaseStale(now: Date, maxAttempts: number) {
    let n = 0
    for (const r of this.rows.filter((r) => r.status === 'SENDING' && r.lockedUntil! < now)) {
      if (r.attempts >= maxAttempts) { r.status = 'FAILED'; r.lastError = 'The sending worker stopped while sending this, and it has used all its attempts.' } else { r.status = 'PENDING'; r.nextAttemptAt = now }
      r.lockedUntil = null; n++
    }
    return n
  }
  async countSentSince(since: Date) { return this.rows.filter((r) => r.status === 'SENT' && r.sentAt! >= since).length }
  async claim(limit: number, now: Date, lockSeconds: number) {
    const due = this.rows.filter((r) => r.status === 'PENDING' && r.nextAttemptAt <= now).sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime()).slice(0, limit)
    for (const r of due) { r.status = 'SENDING'; r.attempts++; r.lockedUntil = new Date(now.getTime() + lockSeconds * 1000) }
    return due.map((r) => ({ id: r.id, attempts: r.attempts }))
  }
  async load(id: string) { return this.get(id).message }
  private sending(id: string) { const r = this.get(id); return r.status === 'SENDING' ? r : null }
  async markSent(id: string, info: { sentTo: string; messageId: string | null; at: Date }) { const r = this.sending(id); if (!r) return false; Object.assign(r, { status: 'SENT', sentTo: info.sentTo, messageId: info.messageId, sentAt: info.at, lockedUntil: null, lastError: null }); return true }
  async markRetry(id: string, info: { nextAttemptAt: Date; error: string }) { const r = this.sending(id); if (!r) return false; Object.assign(r, { status: 'PENDING', nextAttemptAt: info.nextAttemptAt, lastError: info.error, lockedUntil: null }); return true }
  async markFailed(id: string, error: string) { const r = this.sending(id); if (!r) return false; Object.assign(r, { status: 'FAILED', lastError: error, lockedUntil: null }); return true }
  async markSkipped(id: string, reason: string) { const r = this.sending(id); if (!r) return false; Object.assign(r, { status: 'SKIPPED', lastError: reason, lockedUntil: null }); return true }
}

// A mail server we can script: it records what it is given, and can be told to fail for chosen addresses.
export class FakeTransport implements EmailTransport {
  sent: OutgoingEmail[] = []
  failures = new Map<string, unknown[]>() // address -> errors to throw, one per attempt, then success
  async send(m: OutgoingEmail) {
    const queue = this.failures.get(m.to)
    if (queue && queue.length > 0) throw queue.shift()
    this.sent.push(m)
    return { messageId: `<id-${this.sent.length}@test>` }
  }
}