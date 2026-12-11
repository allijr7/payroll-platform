import { describeRange, rangeStatus, rangesOverlap, type ContractDto, type ContractType, type DateRange } from '@payroll/contracts'
import type { CreateContractInput, UpdateContractInput } from '@payroll/validation'
import { AppError, conflict, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { EmployeeRepository } from '../employees/employees.repository.js'
import { todayInNairobi } from '../lib/dates.js'
import type { ContractRecord, ContractRepository } from './contracts.repository.js'

type Actor = { userId: string; organizationId: string }

const TYPE_LABELS: Record<ContractType, string> = {
  PERMANENT: 'permanent',
  FIXED_TERM: 'fixed-term',
  CASUAL: 'casual',
  INTERN: 'internship',
}

const invalid = (path: string, message: string) => new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])
const rangeOf = (c: Pick<ContractRecord, 'startDate' | 'endDate'>): DateRange => ({ start: c.startDate, end: c.endDate })

export function createContractService({
  contracts,
  employees,
  today = () => todayInNairobi(),
}: {
  contracts: ContractRepository
  employees: EmployeeRepository
  today?: () => string // replaced in tests so "today" never changes under them
}) {
  const toDto = (record: ContractRecord): ContractDto => ({ ...record, status: rangeStatus(rangeOf(record), today()) })

  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'EmploymentContract',
    ipAddress: ip ?? null,
  })

  async function requireEmployee(actor: Actor, employeeId: string) {
    if (!(await employees.find(employeeId, actor.organizationId))) throw notFound('Employee not found')
  }

  // A friendly reason first. The database constraint is the real guarantee if two requests race.
  function rejectOverlap(range: DateRange, others: ContractRecord[]) {
    const clash = others.find((other) => rangesOverlap(range, rangeOf(other)))
    if (clash) {
      throw conflict(
        `This overlaps the employee's ${TYPE_LABELS[clash.contractType]} contract (${describeRange(rangeOf(clash))}). End that one first, or choose different dates.`,
      )
    }
  }

  return {
    async list(actor: Actor, employeeId: string): Promise<ContractDto[]> {
      await requireEmployee(actor, employeeId)
      return (await contracts.listForEmployee(actor.organizationId, employeeId)).map(toDto)
    },

    async create(actor: Actor, employeeId: string, input: CreateContractInput, ip?: string | null): Promise<ContractDto> {
      await requireEmployee(actor, employeeId)
      const existing = await contracts.listForEmployee(actor.organizationId, employeeId)
      rejectOverlap({ start: input.startDate, end: input.endDate ?? null }, existing)

      const created = await contracts.createWithAudit(
        actor.organizationId,
        employeeId,
        { contractType: input.contractType, startDate: input.startDate, endDate: input.endDate ?? null, notes: input.notes || null },
        (record): AuditEntry[] => [
          {
            ...base(actor, ip),
            action: 'contract.created',
            entityId: record.id,
            metadata: { employeeId, contractType: record.contractType, startDate: record.startDate, endDate: record.endDate },
          },
        ],
      )
      return toDto(created)
    },

    async update(actor: Actor, employeeId: string, contractId: string, input: UpdateContractInput, ip?: string | null): Promise<ContractDto> {
      const current = await contracts.find(actor.organizationId, employeeId, contractId)
      if (!current) throw notFound('Contract not found')

      const endDate = input.endDate !== undefined ? input.endDate : current.endDate
      const notes = input.notes !== undefined ? input.notes || null : current.notes
      const endChanged = endDate !== current.endDate
      const notesChanged = notes !== current.notes
      if (!endChanged && !notesChanged) return toDto(current) // nothing to do, nothing to log

      if (endDate !== null && endDate < current.startDate) throw invalid('endDate', 'The end date cannot be before the start date')
      if (endDate === null && current.contractType === 'FIXED_TERM') throw invalid('endDate', 'A fixed-term contract needs an end date')
      if (endDate === null && current.contractType === 'INTERN') throw invalid('endDate', 'An internship needs an end date')

      if (endChanged) {
        const others = (await contracts.listForEmployee(actor.organizationId, employeeId)).filter((c) => c.id !== current.id)
        rejectOverlap({ start: current.startDate, end: endDate }, others)
      }

      const updated = await contracts.updateWithAudit(
        actor.organizationId,
        employeeId,
        contractId,
        { ...(endChanged && { endDate }), ...(notesChanged && { notes }) },
        (record): AuditEntry[] => [
          {
            ...base(actor, ip),
            action: 'contract.updated',
            entityId: record.id,
            metadata: {
              employeeId,
              changed: [...(endChanged ? ['endDate'] : []), ...(notesChanged ? ['notes'] : [])],
              ...(endChanged && { endDate: { from: current.endDate, to: endDate } }),
            },
          },
        ],
      )
      if (!updated) throw notFound('Contract not found')
      return toDto(updated)
    },
  }
}

export type ContractService = ReturnType<typeof createContractService>