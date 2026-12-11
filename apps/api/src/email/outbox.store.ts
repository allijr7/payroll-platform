import type { Db } from '@payroll/database'
import type { NotificationKind } from '@payroll/contracts'
import { day } from '../lib/dates.js'

// Everything the worker needs from the database, and nothing more.
export interface OutboxMessage {
  toEmail: string | null // the person's login email
  recipientActive: boolean
  recipientName: string | null // a first name, if their login is linked to an employee
  organizationName: string
  kind: NotificationKind
  period: string | null
  runId: string | null
  employeeId: string | null
}

export interface EmailOutboxStore {
  // Puts back in the queue anything a worker picked up and then never finished (it crashed or was stopped)
  releaseStale(now: Date, maxAttempts: number): Promise<number>
  countSentSince(since: Date): Promise<number>
  // Takes up to `limit` emails that are due, marking each as being sent by us. Two workers never get the same one.
  claim(limit: number, now: Date, lockSeconds: number): Promise<{ id: string; attempts: number }[]>
  load(id: string): Promise<OutboxMessage | null>
  // Each of these only takes effect while the email is still marked as being sent by us. It returns false if
  // someone else has taken it over in the meantime, so a slow worker can never overwrite the result.
  markSent(id: string, info: { sentTo: string; messageId: string | null; at: Date }): Promise<boolean>
  markRetry(id: string, info: { nextAttemptAt: Date; error: string }): Promise<boolean>
  markFailed(id: string, error: string): Promise<boolean>
  markSkipped(id: string, reason: string): Promise<boolean>
}

// Timestamps in these tables are stored as UTC with no time zone. A time handed to raw SQL must say exactly that:
// "2026-11-14T10:00:00.000" with no zone is read as UTC wall-clock time, whatever the database's own clock is set to.
// (And the database's own now() is never used: on a computer whose clock is not UTC it would disagree with
// every time the application writes, and an email could look due hours late, or hours early.)
const ts = (date: Date) => date.toISOString().slice(0, -1)

export function createEmailOutboxStore(db: Db): EmailOutboxStore {
  return {
    async releaseStale(now, maxAttempts) {
      const at = ts(now)
      // Out of attempts: give up rather than send it yet again
      const failed = await db.$executeRaw`
        UPDATE "email_outbox"
        SET status = 'FAILED', "lockedUntil" = NULL, "updatedAt" = ${at}::timestamp,
            "lastError" = 'The sending worker stopped while sending this, and it has used all its attempts.'
        WHERE status = 'SENDING' AND "lockedUntil" < ${at}::timestamp AND attempts >= ${maxAttempts}`
      const released = await db.$executeRaw`
        UPDATE "email_outbox"
        SET status = 'PENDING', "lockedUntil" = NULL, "nextAttemptAt" = ${at}::timestamp, "updatedAt" = ${at}::timestamp
        WHERE status = 'SENDING' AND "lockedUntil" < ${at}::timestamp`
      return failed + released
    },

    countSentSince(since) {
      return db.emailOutbox.count({ where: { status: 'SENT', sentAt: { gte: since } } })
    },

    async claim(limit, now, lockSeconds) {
      const at = ts(now)
      const lockedUntil = ts(new Date(now.getTime() + lockSeconds * 1000))
      // FOR UPDATE SKIP LOCKED: if two workers ask at once, each simply skips the rows the other has, so no email
      // is ever sent twice because of a race
      return db.$queryRaw<{ id: string; attempts: number }[]>`
        UPDATE "email_outbox"
        SET status = 'SENDING', attempts = attempts + 1, "lockedUntil" = ${lockedUntil}::timestamp, "updatedAt" = ${at}::timestamp
        WHERE id IN (
          SELECT id FROM "email_outbox"
          WHERE status = 'PENDING' AND "nextAttemptAt" <= ${at}::timestamp
          ORDER BY "nextAttemptAt", "createdAt"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
        RETURNING id, attempts`
    },

    async load(id) {
      const row = await db.emailOutbox.findUnique({
        where: { id },
        include: {
          organization: { select: { name: true } },
          notification: { include: { user: { select: { id: true, email: true, isActive: true } }, run: { select: { period: true } } } },
        },
      })
      if (!row) return null
      const employee = await db.employee.findFirst({ where: { userId: row.notification.user.id }, select: { firstName: true } })
      return {
        toEmail: row.notification.user.email,
        recipientActive: row.notification.user.isActive,
        recipientName: employee?.firstName ?? null,
        organizationName: row.organization.name,
        kind: row.notification.kind,
        period: row.notification.run ? day(row.notification.run.period)!.slice(0, 7) : null,
        runId: row.notification.runId,
        employeeId: row.notification.employeeId,
      }
    },

    async markSent(id, info) {
      const r = await db.emailOutbox.updateMany({
        where: { id, status: 'SENDING' },
        data: { status: 'SENT', sentAt: info.at, sentTo: info.sentTo, providerMessageId: info.messageId, lockedUntil: null, lastError: null },
      })
      return r.count === 1
    },

    async markRetry(id, info) {
      const r = await db.emailOutbox.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'PENDING', nextAttemptAt: info.nextAttemptAt, lastError: info.error, lockedUntil: null } })
      return r.count === 1
    },

    async markFailed(id, error) {
      const r = await db.emailOutbox.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'FAILED', lastError: error, lockedUntil: null } })
      return r.count === 1
    },

    async markSkipped(id, reason) {
      const r = await db.emailOutbox.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'SKIPPED', lastError: reason, lockedUntil: null } })
      return r.count === 1
    },
  }
}