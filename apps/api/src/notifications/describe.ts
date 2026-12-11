import type { NotificationKind } from '@payroll/contracts'
import { monthLabel } from '../reports/format.js'

// The words and the link for a notification, worked out from what it is about. They are worked out when it is
// read, not stored, so they can be reworded later without touching old notifications, and the link is always
// built from ids we hold: never from anything a person typed. No notification mentions an amount.
export function describeNotification(n: { kind: NotificationKind; period: string | null; runId: string | null; employeeId: string | null }): { title: string; body: string; href: string } {
  switch (n.kind) {
    case 'PAYSLIP_READY': {
      // If we ever lack the details, say it plainly and point at the list rather than at a link that goes nowhere
      if (!n.period || !n.runId || !n.employeeId) {
        return { title: 'Your payslip is ready', body: 'Payroll has been finalized. You can view and download your payslip.', href: '/payslips' }
      }
      const month = monthLabel(n.period)
      return {
        title: `Your payslip for ${month} is ready`,
        body: `Payroll for ${month} has been finalized. You can view and download your payslip.`,
        href: `/payslips/${n.runId}/${n.employeeId}`,
      }
    }
    case 'RUN_SUBMITTED':
      return runEvent(n, 'is waiting for your approval', 'It has been submitted for approval. Review it, then approve it or send it back with a reason.')
    case 'RUN_APPROVED':
      return runEvent(n, 'is ready to finalize', 'It has been approved. Finalizing locks it for good and tells each employee their payslip is ready.')
    case 'RUN_SENT_BACK':
      return runEvent(n, 'was sent back', 'It needs changes before it can be approved. Open it to see why, fix it, calculate again and resubmit.')
  }
}

function runEvent(n: { period: string | null; runId: string | null }, what: string, body: string) {
  if (!n.period || !n.runId) return { title: `A payroll run ${what}`, body, href: '/payroll-runs' }
  return { title: `Payroll for ${monthLabel(n.period)} ${what}`, body, href: `/payroll-runs/${n.runId}` }
}