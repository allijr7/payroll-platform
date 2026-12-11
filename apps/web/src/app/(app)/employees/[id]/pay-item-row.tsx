'use client'

import { useActionState, useEffect, useRef } from 'react'
import { Alert, Badge, Button, Field, Input } from '@payroll/ui'
import type { PayItemDto } from '@payroll/contracts'
import { formatDate, RANGE_STATUS_LABELS, RANGE_STATUS_VARIANTS } from '../../../../lib/format'
import { formatKes } from '../../../../lib/money'
import { endPayItemAction, revisePayItemAction } from './pay-actions'

interface Props {
  item: PayItemDto
  employeeId: string
  canEdit: boolean
  suggestedChangeDate: string // the first of next month, pre-filled for a raise
}

export function PayItemRow({ item, employeeId, canEdit, suggestedChangeDate }: Props) {
  const [reviseState, reviseAction, revising] = useActionState(revisePayItemAction, {})
  const [endState, endAction, ending] = useActionState(endPayItemAction, {})
  const reviseRef = useRef<HTMLDetailsElement>(null)
  const endRef = useRef<HTMLDetailsElement>(null)

  // Fold each editor away once its save has gone through
  useEffect(() => {
    if (reviseState.ok && reviseRef.current) reviseRef.current.open = false
  }, [reviseState.ok])
  useEffect(() => {
    if (endState.ok && endRef.current) endRef.current.open = false
  }, [endState.ok])

  const reviseErrors = reviseState.fieldErrors ?? {}
  const endErrors = endState.fieldErrors ?? {}
  const amountId = `rev-amount-${item.id}`
  const fromId = `rev-from-${item.id}`
  const toId = `end-to-${item.id}`

  return (
    <li className="rounded-md border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{item.name}</span>
          {item.kind === 'ALLOWANCE' && <Badge variant={item.isTaxable ? 'default' : 'muted'}>{item.isTaxable ? 'Taxable' : 'Not taxable'}</Badge>}
          <Badge variant={RANGE_STATUS_VARIANTS[item.status]}>{RANGE_STATUS_LABELS[item.status]}</Badge>
        </div>
        <div className="text-right">
          <p className="font-semibold tabular-nums">{formatKes(item.amount)}</p>
          <p className="text-xs text-muted-foreground">
            {formatDate(item.effectiveFrom)} → {item.effectiveTo ? formatDate(item.effectiveTo) : 'no end date'}
          </p>
        </div>
      </div>

      {canEdit && (
        <div className="mt-3 flex flex-col gap-2">
          {item.effectiveTo === null && (
            <details ref={reviseRef}>
              <summary className="cursor-pointer text-sm text-primary">Change amount</summary>
              <form action={reviseAction} className="mt-3 grid gap-4 sm:grid-cols-2" noValidate>
                <input type="hidden" name="employeeId" value={employeeId} />
                <input type="hidden" name="itemId" value={item.id} />
                {reviseState.error && <Alert variant="error" className="sm:col-span-2">{reviseState.error}</Alert>}
                <Field label="New amount (KES)" htmlFor={amountId} error={reviseErrors.amount} required>
                  <Input
                    id={amountId}
                    name="amount"
                    inputMode="decimal"
                    defaultValue={reviseState.values?.amount}
                    aria-invalid={!!reviseErrors.amount}
                    aria-describedby={reviseErrors.amount ? `${amountId}-error` : undefined}
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Applies from"
                  htmlFor={fromId}
                  error={reviseErrors.effectiveFrom}
                  hint="The current amount ends the day before."
                  required
                >
                  <Input
                    id={fromId}
                    name="effectiveFrom"
                    type="date"
                    min={item.effectiveFrom}
                    defaultValue={reviseState.values?.effectiveFrom ?? suggestedChangeDate}
                    aria-invalid={!!reviseErrors.effectiveFrom}
                    aria-describedby={reviseErrors.effectiveFrom ? `${fromId}-error` : `${fromId}-hint`}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit" size="sm" disabled={revising}>{revising ? 'Saving…' : 'Save new amount'}</Button>
                </div>
              </form>
            </details>
          )}

          <details ref={endRef}>
            <summary className="cursor-pointer text-sm text-primary">{item.effectiveTo ? 'Change end date' : 'Set an end date'}</summary>
            <form action={endAction} className="mt-3 grid gap-4 sm:grid-cols-2" noValidate>
              <input type="hidden" name="employeeId" value={employeeId} />
              <input type="hidden" name="itemId" value={item.id} />
              {endState.error && <Alert variant="error" className="sm:col-span-2">{endState.error}</Alert>}
              <Field label="Last day it applies" htmlFor={toId} error={endErrors.effectiveTo} hint="Leave empty to remove the end date.">
                <Input
                  id={toId}
                  name="effectiveTo"
                  type="date"
                  min={item.effectiveFrom}
                  defaultValue={endState.values?.effectiveTo ?? item.effectiveTo ?? ''}
                  aria-invalid={!!endErrors.effectiveTo}
                  aria-describedby={endErrors.effectiveTo ? `${toId}-error` : `${toId}-hint`}
                />
              </Field>
              <div className="flex items-end">
                <Button type="submit" size="sm" variant="outline" disabled={ending}>{ending ? 'Saving…' : 'Save end date'}</Button>
              </div>
            </form>
          </details>

          {reviseState.ok && reviseState.message && !reviseState.error && !reviseState.fieldErrors && <Alert variant="success">{reviseState.message}</Alert>}
          {endState.ok && endState.message && !endState.error && !endState.fieldErrors && <Alert variant="success">{endState.message}</Alert>}
        </div>
      )}
    </li>
  )
}