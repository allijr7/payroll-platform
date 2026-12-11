import type { Prisma } from '@payroll/database'
import type { NotificationKind } from '@payroll/contracts'

// Every kind of notification that is also sent as an email. (Changing this list is how email is switched on or off
// for a kind of notification.)
export const EMAILED_KINDS: NotificationKind[] = ['PAYSLIP_READY', 'RUN_SUBMITTED', 'RUN_APPROVED', 'RUN_SENT_BACK']

// Adds an email to the outbox for each notification about this run that does not have one yet.
// It runs INSIDE the transaction that creates the notifications, so a notification and its email are created
// together or not at all: there is no moment when one exists without the other. Running it again is harmless,
// because it only adds what is missing (and the database allows one email per notification).
// The time it is due is set here, from the application's clock, never from the database's own.
export async function enqueueNotificationEmails(tx: Prisma.TransactionClient, organizationId: string, runId: string, kinds: NotificationKind[], now: Date = new Date()): Promise<number> {
  const wanted = kinds.filter((kind) => EMAILED_KINDS.includes(kind))
  if (wanted.length === 0) return 0
  const missing = await tx.notification.findMany({ where: { organizationId, runId, kind: { in: wanted }, email: null }, select: { id: true } })
  if (missing.length === 0) return 0
  const created = await tx.emailOutbox.createMany({
    data: missing.map((notification) => ({ organizationId, notificationId: notification.id, nextAttemptAt: now })),
    skipDuplicates: true,
  })
  return created.count
}