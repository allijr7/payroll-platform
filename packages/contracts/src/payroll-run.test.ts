import { describe, expect, it } from 'vitest'
import { calculatePayroll } from './payroll-engine'
import {
  PAYROLL_RUN_STATUSES,
  PAYROLL_RUN_STATUS_LABELS,
  RUN_ACTIONS,
  RUN_TRANSITIONS,
  actionAllowed,
  breaksSeparationOfDuties,
  canTransition,
  hasBlockingErrors,
  isLive,
  locksInputs,
  summarizeLine,
  summarizeRun,
  type PayrollRunStatus,
  type RunAction,
  type RunLineSummary,
} from './payroll-run'

const line = (overrides: Partial<RunLineSummary> = {}): RunLineSummary => ({
  grossPay: '100000.00', netPay: '70441.65', paye: '19308.35', employerCost: '7500.00', errorCount: 0, warningCount: 0, ...overrides,
})
const basic = (amount: string) => ({ kind: 'BASIC_SALARY' as const, name: 'Basic salary', amount, isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })

describe('the steps of a payroll run', () => {
  it('has a plain-language label for every status', () => {
    for (const status of PAYROLL_RUN_STATUSES) expect(PAYROLL_RUN_STATUS_LABELS[status]).toBeTruthy()
  })

  it('follows the flow: draft, calculated, waiting for approval, approved, finalized', () => {
    expect(canTransition('DRAFT', 'CALCULATED')).toBe(true)
    expect(canTransition('CALCULATED', 'PENDING_APPROVAL')).toBe(true)
    expect(canTransition('PENDING_APPROVAL', 'APPROVED')).toBe(true)
    expect(canTransition('APPROVED', 'FINALIZED')).toBe(true)
  })

  it('never skips a step or goes backwards, except a rejection back to draft', () => {
    expect(canTransition('DRAFT', 'APPROVED')).toBe(false)
    expect(canTransition('DRAFT', 'FINALIZED')).toBe(false)
    expect(canTransition('CALCULATED', 'APPROVED')).toBe(false)
    expect(canTransition('APPROVED', 'DRAFT')).toBe(false)
    expect(canTransition('APPROVED', 'CALCULATED')).toBe(false)
    expect(canTransition('PENDING_APPROVAL', 'DRAFT')).toBe(true) // a rejection
  })

  it('treats finalized and cancelled as the end of the road', () => {
    expect(RUN_TRANSITIONS.FINALIZED).toEqual([])
    expect(RUN_TRANSITIONS.CANCELLED).toEqual([])
    for (const status of PAYROLL_RUN_STATUSES) {
      expect(canTransition('FINALIZED', status)).toBe(false)
      expect(canTransition('CANCELLED', status)).toBe(false)
    }
  })

  it('allows cancelling at every step before finalization', () => {
    for (const status of ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED'] as PayrollRunStatus[]) expect(canTransition(status, 'CANCELLED')).toBe(true)
  })
})

describe('the actions on a run', () => {
  it('only ever lead somewhere the steps allow (calculating again keeps it calculated)', () => {
    for (const [action, rule] of Object.entries(RUN_ACTIONS) as [RunAction, (typeof RUN_ACTIONS)[RunAction]][]) {
      for (const from of rule.from) {
        const sameStep = from === rule.to
        expect(sameStep || canTransition(from, rule.to), `${action} from ${from}`).toBe(true)
      }
    }
  })

  it('allows each action only where it makes sense', () => {
    expect(actionAllowed('calculate', 'DRAFT')).toBe(true)
    expect(actionAllowed('calculate', 'CALCULATED')).toBe(true)
    expect(actionAllowed('calculate', 'PENDING_APPROVAL')).toBe(false) // frozen once submitted
    expect(actionAllowed('submit', 'CALCULATED')).toBe(true)
    expect(actionAllowed('submit', 'DRAFT')).toBe(false) // nothing to submit before it is calculated
    expect(actionAllowed('approve', 'PENDING_APPROVAL')).toBe(true)
    expect(actionAllowed('approve', 'CALCULATED')).toBe(false)
    expect(actionAllowed('reject', 'PENDING_APPROVAL')).toBe(true)
    expect(actionAllowed('finalize', 'APPROVED')).toBe(true)
    expect(actionAllowed('finalize', 'PENDING_APPROVAL')).toBe(false)
    for (const action of Object.keys(RUN_ACTIONS) as RunAction[]) expect(actionAllowed(action, 'FINALIZED')).toBe(false)
  })
})

describe('locking a month', () => {
  it('locks the month\'s payroll inputs from the moment a run is submitted', () => {
    expect(['DRAFT', 'CALCULATED', 'CANCELLED'].map((s) => locksInputs(s as PayrollRunStatus))).toEqual([false, false, false])
    expect(['PENDING_APPROVAL', 'APPROVED', 'FINALIZED'].map((s) => locksInputs(s as PayrollRunStatus))).toEqual([true, true, true])
  })

  it('lets a cancelled run give its month back', () => {
    expect(isLive('CANCELLED')).toBe(false)
    for (const status of ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED'] as PayrollRunStatus[]) expect(isLive(status)).toBe(true)
  })
})

describe('separation of duties', () => {
  const run = { preparedById: 'alice', submittedById: 'bob' }
  it('stops the person who prepared or submitted a run from approving it', () => {
    expect(breaksSeparationOfDuties(run, 'alice')).toBe(true)
    expect(breaksSeparationOfDuties(run, 'bob')).toBe(true)
    expect(breaksSeparationOfDuties(run, 'carol')).toBe(false)
  })
  it('copes with a run that has not been submitted yet', () => {
    expect(breaksSeparationOfDuties({ preparedById: 'alice', submittedById: null }, 'alice')).toBe(true)
    expect(breaksSeparationOfDuties({ preparedById: 'alice', submittedById: null }, 'carol')).toBe(false)
  })
})

describe('summarizeLine', () => {
  it('keeps the headline figures of an employee\'s calculation, and counts problems by severity', () => {
    expect(summarizeLine(calculatePayroll({ period: '2026-10', payItems: [basic('100000.00')], inputs: [] }))).toEqual({
      grossPay: '100000.00', netPay: '70441.65', paye: '19308.35', employerCost: '7500.00', errorCount: 0, warningCount: 0,
    })
  })

  it('counts a missing basic salary as an error, and stale rates as a warning', () => {
    expect(summarizeLine(calculatePayroll({ period: '2026-10', payItems: [], inputs: [] }))).toMatchObject({ errorCount: 1, warningCount: 0 })
    expect(summarizeLine(calculatePayroll({ period: '2027-03', payItems: [basic('100000.00')], inputs: [] }))).toMatchObject({ errorCount: 0, warningCount: 1 })
  })
})

describe('summarizeRun', () => {
  it('adds up exactly and counts the employees with problems', () => {
    const totals = summarizeRun([
      line({ grossPay: '100000.10', netPay: '70441.75', paye: '19308.35', employerCost: '7500.00' }),
      line({ grossPay: '0.20', netPay: '0.10', paye: '0.00', employerCost: '0.05', errorCount: 1 }),
      line({ grossPay: '50000.00', netPay: '40000.00', paye: '5000.00', employerCost: '3750.00', warningCount: 2 }),
    ])
    expect(totals).toEqual({
      employeeCount: 3, errorCount: 1, warningCount: 1,
      totalGross: '150000.30', totalNet: '110441.85', totalPaye: '24308.35', totalEmployerCost: '11250.05',
    })
  })

  it('is all zeros for a run with nobody in it', () => {
    expect(summarizeRun([])).toEqual({ employeeCount: 0, errorCount: 0, warningCount: 0, totalGross: '0.00', totalNet: '0.00', totalPaye: '0.00', totalEmployerCost: '0.00' })
  })

  it('blocks a run that has errors', () => {
    expect(hasBlockingErrors(summarizeRun([line()]))).toBe(false)
    expect(hasBlockingErrors(summarizeRun([line(), line({ errorCount: 1 })]))).toBe(true)
  })
})