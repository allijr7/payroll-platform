import {
  describeRange,
  rangeStatus,
  rangesOverlap,
  summarizePay,
  type DateRange,
  type PayItemDto,
  type PayItemKind,
  type PaySummary,
} from '@payroll/contracts'
import type { CreatePayItemInput, EndPayItemInput, RevisePayItemInput } from '@payroll/validation'
import { AppError, conflict, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { EmployeeRepository } from '../employees/employees.repository.js'
import { dayBefore, todayInNairobi } from '../lib/dates.js'
import type { PayItemRecord, PayItemRepository } from './pay-items.repository.js'

type Actor = { userId: string; organizationId: string }

const KIND_ORDER: Record<PayItemKind, number> = { BASIC_SALARY: 0, ALLOWANCE: 1, DEDUCTION: 2 }

const invalid = (path: string, message: string) => new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])
const rangeOf = (item: Pick<PayItemRecord, 'effectiveFrom' | 'effectiveTo'>): DateRange => ({ start: item.effectiveFrom, end: item.effectiveTo })
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function createPayItemService({
  payItems,
  employees,
  today = () => todayInNairobi(),
}: {
  payItems: PayItemRepository
  employees: EmployeeRepository
  today?: () => string // replaced in tests so "today" never changes under them
}) {
  const toDto = (record: PayItemRecord): PayItemDto => ({ ...record, status: rangeStatus(rangeOf(record), today()) })

  // Audit entries say WHICH item changed and when, never the amount: pay figures stay out of the log
  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'PayItem',
    ipAddress: ip ?? null,
  })

  async function requireEmployee(actor: Actor, employeeId: string) {
    if (!(await employees.find(employeeId, actor.organizationId))) throw notFound('Employee not found')
  }

  async function requireItem(actor: Actor, employeeId: string, itemId: string) {
    const item = await payItems.find(actor.organizationId, employeeId, itemId)
    if (!item) throw notFound('Pay item not found')
    return item
  }

  // A friendly reason first. The database constraint is the real guarantee if two requests race.
  function rejectOverlap(range: DateRange, name: string, others: PayItemRecord[]) {
    const clash = others.find((other) => sameName(other.name, name) && rangesOverlap(range, rangeOf(other)))
    if (clash) {
      throw conflict(
        `This overlaps the employee's existing "${clash.name}" (${describeRange(rangeOf(clash))}). To give it a new amount, use "Change amount" so the new one starts on a date; otherwise end the existing one first.`,
      )
    }
  }

  return {
    // Every item (the history) plus what the employee is paid on one day, today unless asked otherwise
    async list(actor: Actor, employeeId: string, on?: string): Promise<{ items: PayItemDto[]; pay: PaySummary }> {
      await requireEmployee(actor, employeeId)
      const records = await payItems.listForEmployee(actor.organizationId, employeeId)
      const items = records
        .map(toDto)
        .sort(
          (a, b) =>
            KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
            a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
            (a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0),
        )
      return { items, pay: summarizePay(items, on ?? today()) }
    },

    async create(actor: Actor, employeeId: string, input: CreatePayItemInput, ip?: string | null): Promise<PayItemDto> {
      await requireEmployee(actor, employeeId)
      const existing = await payItems.listForEmployee(actor.organizationId, employeeId)
      rejectOverlap({ start: input.effectiveFrom, end: input.effectiveTo }, input.name, existing)

      const created = await payItems.createWithAudit(actor.organizationId, employeeId, input, (record): AuditEntry[] => [
        {
          ...base(actor, ip),
          action: 'pay_item.created',
          entityId: record.id,
          metadata: { employeeId, kind: record.kind, name: record.name, effectiveFrom: record.effectiveFrom, effectiveTo: record.effectiveTo },
        },
      ])
      return toDto(created)
    },

    // The raise. The old amount ends the day before the new one starts, so no day is ever without
    // an amount, and no day ever has two.
    async revise(
      actor: Actor,
      employeeId: string,
      itemId: string,
      input: RevisePayItemInput,
      ip?: string | null,
    ): Promise<{ previous: PayItemDto; current: PayItemDto }> {
      const item = await requireItem(actor, employeeId, itemId)

      if (item.effectiveTo !== null) {
        throw conflict(`"${item.name}" ended on ${item.effectiveTo}. Add a new "${item.name}" instead of changing this one.`)
      }
      if (input.effectiveFrom <= item.effectiveFrom) {
        throw invalid('effectiveFrom', `The change must start after the current amount began (${item.effectiveFrom})`)
      }
      if (input.amount === item.amount) throw invalid('amount', 'That is already the current amount')

      const result = await payItems.reviseWithAudit(
        actor.organizationId,
        employeeId,
        itemId,
        { closeOn: dayBefore(input.effectiveFrom), amount: input.amount, effectiveFrom: input.effectiveFrom },
        (previous, current): AuditEntry[] => [
          {
            ...base(actor, ip),
            action: 'pay_item.revised',
            entityId: current.id,
            metadata: { employeeId, kind: current.kind, name: current.name, effectiveFrom: current.effectiveFrom, replaced: previous.id },
          },
        ],
      )
      if (!result) throw conflict('This item was just changed by someone else. Reload the page and look again.')
      return { previous: toDto(result.previous), current: toDto(result.current) }
    },

    // Give an item an end date, move its end date, or (null) take the end date off again
    async end(actor: Actor, employeeId: string, itemId: string, input: EndPayItemInput, ip?: string | null): Promise<PayItemDto> {
      const item = await requireItem(actor, employeeId, itemId)
      if (input.effectiveTo === item.effectiveTo) return toDto(item) // nothing to do, nothing to log

      if (input.effectiveTo !== null && input.effectiveTo < item.effectiveFrom) {
        throw invalid('effectiveTo', `The end date cannot be before the item starts (${item.effectiveFrom})`)
      }
      const others = (await payItems.listForEmployee(actor.organizationId, employeeId)).filter((o) => o.id !== item.id)
      rejectOverlap({ start: item.effectiveFrom, end: input.effectiveTo }, item.name, others)

      const updated = await payItems.endWithAudit(actor.organizationId, employeeId, itemId, input.effectiveTo, (record): AuditEntry[] => [
        {
          ...base(actor, ip),
          action: 'pay_item.ended',
          entityId: record.id,
          metadata: { employeeId, kind: record.kind, name: record.name, effectiveTo: { from: item.effectiveTo, to: record.effectiveTo } },
        },
      ])
      if (!updated) throw notFound('Pay item not found')
      return toDto(updated)
    },
  }
}

export type PayItemService = ReturnType<typeof createPayItemService>