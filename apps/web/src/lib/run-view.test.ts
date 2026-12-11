import { describe, expect, it } from 'vitest'
import type { PayrollRunDto, PayrollRunStatus, RunAction } from '@payroll/contracts'
import { RUN_STATUS_VARIANTS, formatWhen, runActionsFor, runSteps } from './run-view'

const person = (id: string) => ({ id, email: `${id}@example.com` })
const totals = (overrides: Partial<PayrollRunDto['totals']> = {}) => ({
  employeeCount: 3, errorCount: 0, warningCount: 0, totalGross: '300000.00', totalNet: '220000.00', totalPaye: '40000.00', totalEmployerCost: '22000.00', ...overrides,
})
const run = (overrides: Partial<PayrollRunDto> = {}): PayrollRunDto => ({
  id: 'r1', period: '2026-10', status: 'DRAFT', preparedBy: person('prep'),
  calculatedAt: null, submittedBy: null, submittedAt: null, approvedBy: null, approvedAt: null, finalizedBy: null, finalizedAt: null,
  cancelledBy: null, cancelledAt: null, reason: null, totals: totals(), ...overrides,
})
const calculated = (o: Partial<PayrollRunDto> = {}) => run({ status: 'CALCULATED', calculatedAt: '2026-11-01T08:00:00.000Z', ...o })
const pending = (o: Partial<PayrollRunDto> = {}) => calculated({ status: 'PENDING_APPROVAL', submittedBy: person('prep'), submittedAt: '2026-11-01T09:00:00.000Z', ...o })
const approved = (o: Partial<PayrollRunDto> = {}) => pending({ status: 'APPROVED', approvedBy: person('appr'), approvedAt: '2026-11-01T10:00:00.000Z', ...o })

const labels = (r: PayrollRunDto, id: string, role: Parameters<typeof runActionsFor>[1]['role']) => runActionsFor(r, { id, role }).map((a) => a.action)

describe('formatWhen', () => {
  it('shows Nairobi time, which is three hours ahead of UTC', () => {
    expect(formatWhen('2026-10-15T09:05:00.000Z')).toBe('15 Oct 2026, 12:05')
    expect(formatWhen('2026-10-31T21:05:00.000Z')).toBe('1 Nov 2026, 00:05') // already the next day in Nairobi
    expect(formatWhen('2026-12-31T20:59:00.000Z')).toBe('31 Dec 2026, 23:59')
  })
  it('shows a dash for nothing', () => {
    expect(formatWhen(null)).toBe('—')
  })
})

describe('RUN_STATUS_VARIANTS', () => {
  it('has a colour for every status', () => {
    for (const status of ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED', 'CANCELLED'] as PayrollRunStatus[]) expect(RUN_STATUS_VARIANTS[status]).toBeTruthy()
  })
})

describe('runSteps', () => {
  const states = (r: PayrollRunDto) => runSteps(r).map((s) => s.state)

  it('marks where the run is', () => {
    expect(states(run())).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
    expect(states(calculated())).toEqual(['done', 'current', 'upcoming', 'upcoming', 'upcoming'])
    expect(states(pending())).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming'])
    expect(states(approved())).toEqual(['done', 'done', 'done', 'current', 'upcoming'])
  })

  it('shows every step done for a finalized run, with who did what and when', () => {
    const final = approved({ status: 'FINALIZED', finalizedBy: person('fin'), finalizedAt: '2026-11-02T07:00:00.000Z' })
    expect(states(final)).toEqual(['done', 'done', 'done', 'done', 'done'])
    const steps = runSteps(final)
    expect(steps.map((s) => s.by?.id ?? null)).toEqual(['prep', null, 'prep', 'appr', 'fin'])
    expect(steps[4]!.at).toBe('2026-11-02T07:00:00.000Z')
  })

  it('forgets the submission when a run is sent back', () => {
    const sentBack = run({ calculatedAt: '2026-11-01T08:00:00.000Z', reason: 'Recheck the overtime' })
    expect(states(sentBack)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
    expect(runSteps(sentBack)[1]!.at).toBeNull() // the earlier calculation is not shown as a step reached
  })

  it('shows how far a cancelled run got, with nothing current', () => {
    expect(states(pending({ status: 'CANCELLED' }))).toEqual(['done', 'done', 'done', 'upcoming', 'upcoming'])
    expect(states(run({ status: 'CANCELLED' }))).toEqual(['done', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
  })
})

describe('runActionsFor: what each person is offered', () => {
  it('offers a payroll officer to calculate, and to cancel, on a draft', () => {
    expect(labels(run(), 'x', 'PAYROLL_OFFICER')).toEqual(['calculate', 'cancel'])
  })
  it('offers a payroll officer to calculate again, submit and cancel on a calculated run', () => {
    const views = runActionsFor(calculated(), { id: 'x', role: 'PAYROLL_OFFICER' })
    expect(views.map((v) => [v.action, v.label])).toEqual([['calculate', 'Calculate again'], ['submit', 'Submit for approval'], ['cancel', 'Cancel run']])
  })
  it('offers an approver to approve or send back what is waiting, and nothing else', () => {
    expect(labels(pending(), 'appr', 'APPROVER')).toEqual(['approve', 'reject'])
  })
  it('offers an approver to finalize an approved run (and not to cancel: that is for whoever prepares)', () => {
    expect(labels(approved(), 'appr', 'APPROVER')).toEqual(['finalize'])
  })
  it('offers an administrator everything that fits the step', () => {
    expect(labels(calculated(), 'admin', 'ADMIN')).toEqual(['calculate', 'submit', 'cancel'])
    expect(labels(pending(), 'admin', 'ADMIN')).toEqual(['approve', 'reject', 'cancel'])
    expect(labels(approved(), 'admin', 'ADMIN')).toEqual(['finalize', 'cancel'])
  })
  it('offers HR and plain employees nothing', () => {
    for (const role of ['HR_OFFICER', 'EMPLOYEE'] as const) expect(labels(calculated(), 'x', role)).toEqual([])
  })
  it('offers nothing on a finalized or cancelled run', () => {
    for (const status of ['FINALIZED', 'CANCELLED'] as const) {
      expect(labels(approved({ status }), 'admin', 'ADMIN')).toEqual([])
    }
  })

  it('asks for a reason when sending back or cancelling, and for confirmation before the steps that cannot be undone', () => {
    const [reject] = runActionsFor(pending(), { id: 'appr', role: 'APPROVER' }).filter((v) => v.action === 'reject')
    expect(reject).toMatchObject({ needsReason: true, confirm: null })
    const [finalize] = runActionsFor(approved(), { id: 'appr', role: 'APPROVER' })
    expect(finalize).toMatchObject({ action: 'finalize', needsReason: false, confirm: 'Finalize payroll for October 2026? This locks it for good.' })
    const cancel = runActionsFor(calculated(), { id: 'x', role: 'PAYROLL_OFFICER' }).find((v) => v.action === 'cancel')
    expect(cancel).toMatchObject({ needsReason: true, confirm: 'Cancel the October 2026 payroll run? Its month will be free to start again.' })
  })
})

describe('runActionsFor: when a step is blocked', () => {
  it('shows approve and send back disabled, with the reason, to whoever prepared or submitted the run', () => {
    const views = runActionsFor(pending(), { id: 'prep', role: 'ADMIN' })
    expect(views.find((v) => v.action === 'approve')?.disabledReason).toBe('You prepared or submitted this run, so someone else must approve it.')
    expect(views.find((v) => v.action === 'reject')?.disabledReason).toBe('You prepared or submitted this run, so someone else must send it back.')
    expect(views.find((v) => v.action === 'cancel')?.disabledReason).toBeNull()
  })

  it('does the same for finalizing, and for whoever submitted it though someone else prepared it', () => {
    expect(runActionsFor(approved(), { id: 'prep', role: 'ADMIN' }).find((v) => v.action === 'finalize')?.disabledReason).toBe(
      'You prepared or submitted this run, so someone else must finalize it.',
    )
    const submittedByAdmin = pending({ submittedBy: person('admin') })
    expect(runActionsFor(submittedByAdmin, { id: 'admin', role: 'ADMIN' }).find((v) => v.action === 'approve')?.disabledReason).not.toBeNull()
    expect(runActionsFor(submittedByAdmin, { id: 'appr', role: 'APPROVER' }).find((v) => v.action === 'approve')?.disabledReason).toBeNull()
  })

  it('shows submit disabled while any employee has errors, saying how many', () => {
    const submit = (n: number) => runActionsFor(calculated({ totals: totals({ errorCount: n }) }), { id: 'x', role: 'PAYROLL_OFFICER' }).find((v) => v.action === 'submit')
    expect(submit(0)?.disabledReason).toBeNull()
    expect(submit(1)?.disabledReason).toBe('1 employee has errors. Fix it, then calculate again.')
    expect(submit(4)?.disabledReason).toBe('4 employees have errors. Fix them, then calculate again.')
  })

  it('shows submit disabled for a run with nobody in it', () => {
    const empty = calculated({ totals: totals({ employeeCount: 0 }) })
    expect(runActionsFor(empty, { id: 'x', role: 'PAYROLL_OFFICER' }).find((v) => v.action === 'submit')?.disabledReason).toBe(
      'Nobody was employed in October 2026, so there is nothing to submit.',
    )
  })

  it('never disables calculating or cancelling', () => {
    for (const action of ['calculate', 'cancel'] as RunAction[]) {
      const view = runActionsFor(calculated({ totals: totals({ errorCount: 2 }) }), { id: 'prep', role: 'ADMIN' }).find((v) => v.action === action)
      expect(view?.disabledReason).toBeNull()
    }
  })
})