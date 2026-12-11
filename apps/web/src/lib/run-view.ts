import {
  actionAllowed,
  breaksSeparationOfDuties,
  can,
  type ActorRef,
  type PayrollRunDto,
  type PayrollRunStatus,
  type Permission,
  type RunAction,
  type UserRole,
} from '@payroll/contracts'
import { formatDate } from './format'
import { periodLabel } from './period'

export const RUN_STATUS_VARIANTS: Record<PayrollRunStatus, 'muted' | 'default' | 'warning' | 'success' | 'danger'> = {
  DRAFT: 'muted',
  CALCULATED: 'default',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'default',
  FINALIZED: 'success',
  CANCELLED: 'danger',
}

// "2026-10-31T21:05:00.000Z" -> "1 Nov 2026, 00:05". Always Nairobi time, whatever computer shows it.
export function formatWhen(iso: string | null): string {
  if (!iso) return '—'
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${formatDate(`${get('year')}-${get('month')}-${get('day')}`)}, ${get('hour')}:${get('minute')}`
}

// ---- the progress tracker -------------------------------------------------------------------------

export interface RunStep {
  status: Exclude<PayrollRunStatus, 'CANCELLED'>
  label: string
  state: 'done' | 'current' | 'upcoming'
  by: ActorRef | null
  at: string | null
}

const FLOW: { status: RunStep['status']; label: string }[] = [
  { status: 'DRAFT', label: 'Started' },
  { status: 'CALCULATED', label: 'Calculated' },
  { status: 'PENDING_APPROVAL', label: 'Submitted for approval' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'FINALIZED', label: 'Finalized' },
]

// Five steps with the one the run is at marked. A cancelled run shows how far it got, and none as current.
export function runSteps(run: PayrollRunDto): RunStep[] {
  const currentIndex = run.status === 'CANCELLED' ? -1 : FLOW.findIndex((step) => step.status === run.status)
  const reached = run.finalizedAt ? 4 : run.approvedAt ? 3 : run.submittedAt ? 2 : run.calculatedAt ? 1 : 0
  const who: Record<RunStep['status'], { by: ActorRef | null; at: string | null }> = {
    DRAFT: { by: run.preparedBy, at: null },
    CALCULATED: { by: null, at: run.calculatedAt },
    PENDING_APPROVAL: { by: run.submittedBy, at: run.submittedAt },
    APPROVED: { by: run.approvedBy, at: run.approvedAt },
    FINALIZED: { by: run.finalizedBy, at: run.finalizedAt },
  }
  return FLOW.map((step, index) => {
    const state: RunStep['state'] =
      run.status === 'CANCELLED' ? (index <= reached ? 'done' : 'upcoming')
      : run.status === 'FINALIZED' ? 'done'
      : index < currentIndex ? 'done'
      : index === currentIndex ? 'current'
      : 'upcoming'
    // What happened at a step is only worth showing once the run is there (a run sent back forgets its submission)
    const known = state !== 'upcoming' ? who[step.status] : { by: null, at: null }
    return { ...step, state, by: known.by, at: known.at }
  })
}

// ---- the buttons -------------------------------------------------------------------------------------

export interface RunActionView {
  action: RunAction
  label: string
  needsReason: boolean // sending back and cancelling must say why
  confirm: string | null // a question to ask before going ahead, for the steps that cannot be undone
  disabledReason: string | null // shown instead of a working button
}

const PERMISSIONS: Record<RunAction, Permission> = {
  calculate: 'payroll-run:prepare',
  submit: 'payroll-run:prepare',
  cancel: 'payroll-run:prepare',
  approve: 'payroll-run:approve',
  reject: 'payroll-run:approve',
  finalize: 'payroll-run:finalize',
}
const ORDER: RunAction[] = ['calculate', 'submit', 'approve', 'reject', 'finalize', 'cancel']
const BLOCKED_PHRASES: Partial<Record<RunAction, string>> = { approve: 'approve it', reject: 'send it back', finalize: 'finalize it' }

// Only what this person may do to this run right now. A step they could do but are blocked from (they prepared
// the run, or it has errors) is shown disabled with the reason, so nobody is left guessing why it is missing.
export function runActionsFor(run: PayrollRunDto, user: { id: string; role: UserRole }): RunActionView[] {
  const month = periodLabel(run.period)
  return ORDER.filter((action) => can(user.role, PERMISSIONS[action]) && actionAllowed(action, run.status)).map((action) => {
    let disabledReason: string | null = null
    if (BLOCKED_PHRASES[action] && breaksSeparationOfDuties({ preparedById: run.preparedBy.id, submittedById: run.submittedBy?.id ?? null }, user.id)) {
      disabledReason = `You prepared or submitted this run, so someone else must ${BLOCKED_PHRASES[action]}.`
    } else if (action === 'submit' && run.totals.employeeCount === 0) {
      disabledReason = `Nobody was employed in ${month}, so there is nothing to submit.`
    } else if (action === 'submit' && run.totals.errorCount > 0) {
      const n = run.totals.errorCount
      disabledReason = `${n} ${n === 1 ? 'employee has' : 'employees have'} errors. Fix ${n === 1 ? 'it' : 'them'}, then calculate again.`
    }
    return {
      action,
      label: {
        calculate: run.status === 'CALCULATED' ? 'Calculate again' : 'Calculate',
        submit: 'Submit for approval',
        approve: 'Approve',
        reject: 'Send back',
        finalize: 'Finalize',
        cancel: 'Cancel run',
      }[action],
      needsReason: action === 'reject' || action === 'cancel',
      confirm:
        action === 'finalize' ? `Finalize payroll for ${month}? This locks it for good.`
        : action === 'cancel' ? `Cancel the ${month} payroll run? Its month will be free to start again.`
        : null,
      disabledReason,
    }
  })
}