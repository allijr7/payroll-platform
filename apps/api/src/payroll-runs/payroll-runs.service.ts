import { isDeepStrictEqual } from 'node:util'
import {
  FIRST_SUPPORTED_PERIOD,
  PAYROLL_RUN_STATUS_LABELS,
  actionAllowed,
  breaksSeparationOfDuties,
  calculatePayroll,
  hasBlockingErrors,
  isSupportedPeriod,
  periodOf,
  summarizeLine,
  summarizeRun,
  type PayrollResult,
  type PayrollRunDto,
  type PayrollRunLineDto,
  type RunAction,
} from '@payroll/contracts'
import type { CreatePayrollRunInput } from '@payroll/validation'
import { AppError, conflict, forbidden, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import { todayInNairobi } from '../lib/dates.js'
import type { NewRunLine, PayrollRunRepository, RunFilter } from './payroll-runs.repository.js'

type Actor = { userId: string; organizationId: string }

const invalid = (path: string, message: string) => new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])

const ACTION_VERBS: Record<RunAction, string> = {
  calculate: 'calculated',
  submit: 'submitted',
  approve: 'approved',
  reject: 'sent back',
  finalize: 'finalized',
  cancel: 'cancelled',
}

export function createPayrollRunService({
  runs,
  today = () => todayInNairobi(),
}: {
  runs: PayrollRunRepository
  today?: () => string // replaced in tests so "this month" never changes under them
}) {
  // Audit entries say which run and which month, and how many people: never an amount
  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'PayrollRun',
    ipAddress: ip ?? null,
  })
  const about = (run: PayrollRunDto) => ({ period: run.period })

  async function requireRun(actor: Actor, id: string): Promise<PayrollRunDto> {
    const run = await runs.find(actor.organizationId, id)
    if (!run) throw notFound('Payroll run not found')
    return run
  }

  // Each action is only allowed from certain steps. (The database enforces the same table.)
  function assertAllowed(action: RunAction, run: PayrollRunDto) {
    if (!actionAllowed(action, run.status)) {
      throw conflict(`This payroll run is ${PAYROLL_RUN_STATUS_LABELS[run.status].toLowerCase()}, so it cannot be ${ACTION_VERBS[action]}.`)
    }
  }

  // Whoever prepared or submitted a run may not approve, send back or finalize it, whatever their role
  function assertIndependent(actor: Actor, run: PayrollRunDto, whatToDo: string) {
    if (breaksSeparationOfDuties({ preparedById: run.preparedBy.id, submittedById: run.submittedBy?.id ?? null }, actor.userId)) {
      throw forbidden(`You prepared or submitted this payroll run, so someone else must ${whatToDo}.`)
    }
  }

  // Works out every employee's month, from the pay and inputs as they are right now
  async function calculateEveryone(organizationId: string, period: string): Promise<NewRunLine[]> {
    const data = await runs.loadCalculationData(organizationId, period)
    return data.map((employee) => {
      const calculation = calculatePayroll({ period, payItems: employee.payItems, inputs: employee.inputs })
      return {
        employeeId: employee.employeeId,
        employeeNumber: employee.employeeNumber,
        employeeName: employee.employeeName,
        calculation,
        ...summarizeLine(calculation),
      }
    })
  }

  // Has anything the figures depend on changed since the run was calculated? Re-works everything out and
  // compares it, employee by employee, with what was stored. This is what keeps "what was approved" the same as
  // "what is paid", even though pay items (unlike inputs) are not locked while a run waits.
  async function assertUnchanged(actor: Actor, run: PayrollRunDto, advice: string) {
    const [stored, fresh] = await Promise.all([runs.loadStoredCalculations(actor.organizationId, run.id), calculateEveryone(actor.organizationId, run.period)])
    const storedByEmployee = new Map(stored.map((s) => [s.employeeId, s]))
    const changed: string[] = []
    for (const line of fresh) {
      const before = storedByEmployee.get(line.employeeId)
      // Both sides go through JSON, so a missing key and an undefined one are the same thing
      if (!before || !isDeepStrictEqual(before.calculation, JSON.parse(JSON.stringify(line.calculation)))) changed.push(line.employeeNumber)
      storedByEmployee.delete(line.employeeId)
    }
    for (const gone of storedByEmployee.values()) changed.push(gone.employeeNumber) // no longer part of the month
    if (changed.length > 0) {
      throw conflict(`Pay or payroll inputs have changed since this run was calculated (${changed.sort().join(', ')}). ${advice}`)
    }
  }

  return {
    list(actor: Actor, filter: RunFilter): Promise<PayrollRunDto[]> {
      return runs.list(actor.organizationId, filter)
    },

    async get(actor: Actor, id: string): Promise<{ run: PayrollRunDto; lines: PayrollRunLineDto[] }> {
      const run = await requireRun(actor, id)
      return { run, lines: await runs.listLines(actor.organizationId, id) }
    },

    // One employee's whole calculation within the run, as it was worked out
    async getLine(actor: Actor, id: string, employeeId: string): Promise<PayrollRunLineDto & { calculation: PayrollResult }> {
      await requireRun(actor, id)
      const line = await runs.findLine(actor.organizationId, id, employeeId)
      if (!line) throw notFound('That employee is not in this payroll run')
      return line
    },

    async create(actor: Actor, input: CreatePayrollRunInput, ip?: string | null): Promise<PayrollRunDto> {
      if (!isSupportedPeriod(input.period)) {
        throw invalid('period', `Payroll can be worked out from ${FIRST_SUPPORTED_PERIOD} onwards, not for ${input.period}`)
      }
      if (input.period > periodOf(today())) {
        throw invalid('period', `Payroll for ${input.period} cannot be started before that month has begun`)
      }
      const live = await runs.findLive(actor.organizationId, input.period)
      if (live) {
        throw conflict(
          `There is already a ${PAYROLL_RUN_STATUS_LABELS[live.status].toLowerCase()} payroll run for ${input.period}. Cancel it first if you need to start again.`,
        )
      }
      return runs.create(actor.organizationId, input.period, actor.userId, (run): AuditEntry[] => [
        { ...base(actor, ip), action: 'payroll_run.created', entityId: run.id, metadata: about(run) },
      ])
    },

    // Works out everyone who was employed in the month and stores each calculation as a line of the run.
    // Allowed again and again until the run is submitted.
    async calculate(actor: Actor, id: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('calculate', run)

      const lines = await calculateEveryone(actor.organizationId, run.period)
      const totals = summarizeRun(lines)
      const saved = await runs.saveCalculation(actor.organizationId, id, lines, totals, (updated): AuditEntry[] => [
        {
          ...base(actor, ip),
          action: 'payroll_run.calculated',
          entityId: updated.id,
          metadata: { ...about(updated), employees: totals.employeeCount, employeesWithErrors: totals.errorCount, employeesWithWarnings: totals.warningCount },
        },
      ])
      if (!saved) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return saved
    },

    async submit(actor: Actor, id: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('submit', run)

      if (run.totals.employeeCount === 0) {
        throw conflict(`Nobody was employed in ${run.period}, so there is nothing to submit.`)
      }
      if (hasBlockingErrors(run.totals)) {
        const n = run.totals.errorCount
        throw conflict(`${n} ${n === 1 ? 'employee has' : 'employees have'} errors that must be fixed before this run can be submitted. Fix them, then calculate the run again.`)
      }
      await assertUnchanged(actor, run, 'Calculate the run again.')

      const submitted = await runs.transition(
        actor.organizationId,
        id,
        ['CALCULATED'],
        { status: 'PENDING_APPROVAL', submittedById: actor.userId, submittedAt: new Date() },
        (updated): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_run.submitted', entityId: updated.id, metadata: about(updated) }],
        { notify: { kind: 'RUN_SUBMITTED', excludeUserIds: [run.preparedBy.id, actor.userId] } },
      )
      if (!submitted) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return submitted
    },

    async approve(actor: Actor, id: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('approve', run)
      assertIndependent(actor, run, 'approve it')       // in approve

      const approved = await runs.transition(
        actor.organizationId,
        id,
        ['PENDING_APPROVAL'],
        { status: 'APPROVED', approvedById: actor.userId, approvedAt: new Date() },
        (updated): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_run.approved', entityId: updated.id, metadata: about(updated) }],
        { notify: { kind: 'RUN_APPROVED', excludeUserIds: [run.preparedBy.id, ...(run.submittedBy ? [run.submittedBy.id] : []), actor.userId] } },
      )
      if (!approved) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return approved
    },

    // Sends a submitted run back to draft, with the reason kept. The month's inputs are open again.
    async reject(actor: Actor, id: string, reason: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('reject', run)
      assertIndependent(actor, run, 'send it back')     // in reject

      const rejected = await runs.transition(
        actor.organizationId,
        id,
        ['PENDING_APPROVAL'],
        { status: 'DRAFT', submittedById: null, submittedAt: null, reason },
        (updated): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_run.rejected', entityId: updated.id, metadata: { ...about(updated), reason } }],
        { notify: { kind: 'RUN_SENT_BACK', recipientUserIds: [run.preparedBy.id, ...(run.submittedBy ? [run.submittedBy.id] : [])] } },
      )
      if (!rejected) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return rejected
    },

    // The last step. Before locking, the figures are worked out once more and compared with the frozen lines.
    async finalize(actor: Actor, id: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('finalize', run)
      assertIndependent(actor, run, 'finalize it')      // in finalize
      await assertUnchanged(actor, run, 'Cancel this run and start a new one, so that what is approved is what is paid.')

      const finalized = await runs.transition(
        actor.organizationId,
        id,
        ['APPROVED'],
        { status: 'FINALIZED', finalizedById: actor.userId, finalizedAt: new Date() },
        (updated): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_run.finalized', entityId: updated.id, metadata: about(updated) }],
        { notify: { kind: 'PAYSLIP_READY' } },
      )
      if (!finalized) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return finalized
    },

    // Stops a run before it is finalized and gives its month back
    async cancel(actor: Actor, id: string, reason: string, ip?: string | null): Promise<PayrollRunDto> {
      const run = await requireRun(actor, id)
      assertAllowed('cancel', run)

      const cancelled = await runs.transition(
        actor.organizationId,
        id,
        ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED'],
        { status: 'CANCELLED', cancelledById: actor.userId, cancelledAt: new Date(), reason },
        (updated): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_run.cancelled', entityId: updated.id, metadata: { ...about(updated), reason } }],
      )
      if (!cancelled) throw conflict('This payroll run was just changed by someone else. Reload the page and look again.')
      return cancelled
    },
  }
}

export type PayrollRunService = ReturnType<typeof createPayrollRunService>