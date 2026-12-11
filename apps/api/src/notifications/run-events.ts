import type { Prisma } from '@payroll/database'
import { rolesToNotify, selectRunRecipients, type RunNotificationPlan } from '@payroll/contracts'
import { createPayslipReadyNotifications } from './payslip-ready.js'
import { enqueueNotificationEmails } from '../email/enqueue.js'

// Creates the notifications for one step of a payroll run, for the people who have something to do about it.
// It runs INSIDE the transaction that takes the step, so the step and its notifications always happen together:
// never a step without its notifications, and never a notification for a step that did not happen.
//
// Retrying is handled differently for the two sorts:
//  - "payslip ready" is protected by the database itself (one per person per run), so running it twice creates nothing;
//  - the others are protected by the step: a run can only be submitted, approved or sent back by a real change of
//    status, which happens once, so there is no second attempt to guard against. (A run submitted again after being
//    sent back is a NEW event, and rightly tells the approvers again.)
//
// Returns how many notifications were created.
export async function createRunNotifications(tx: Prisma.TransactionClient, organizationId: string, runId: string, plan: RunNotificationPlan): Promise<number> {
  const created = await createNotifications(tx, organizationId, runId, plan)
  // Each notification gets its email, in the same transaction: the two exist together or not at all
  await enqueueNotificationEmails(tx, organizationId, runId, [plan.kind])
  return created
}

async function createNotifications(tx: Prisma.TransactionClient, organizationId: string, runId: string, plan: RunNotificationPlan): Promise<number> {
  if (plan.kind === 'PAYSLIP_READY') return createPayslipReadyNotifications(tx, organizationId, runId)

  // Ask only for people who could be told, then let the shared rule make the final choice (so the database code and
  // the test fakes cannot disagree about who gets what).
  const candidates = await tx.user.findMany({
    where: {
      organizationId,
      isActive: true,
      ...(plan.kind === 'RUN_SENT_BACK' ? { id: { in: plan.recipientUserIds } } : { role: { in: rolesToNotify(plan.kind) } }),
    },
    select: { id: true, role: true, isActive: true },
  })
  const recipients = selectRunRecipients(plan, candidates)
  if (recipients.length === 0) return 0

  const created = await tx.notification.createMany({
    data: recipients.map((userId) => ({ organizationId, userId, kind: plan.kind, runId })),
  })
  return created.count
}