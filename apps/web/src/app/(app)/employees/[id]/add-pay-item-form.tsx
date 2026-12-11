'use client'

import { useActionState, useEffect, useRef } from 'react'
import { Alert, Button, Field, Input, Select } from '@payroll/ui'
import { PAY_ITEM_KINDS, type PayItemKind } from '@payroll/contracts'
import { createPayItemAction } from './pay-actions'

const KIND_LABELS: Record<PayItemKind, string> = {
  BASIC_SALARY: 'Basic salary',
  ALLOWANCE: 'Allowance',
  DEDUCTION: 'Deduction',
}

export function AddPayItemForm({ employeeId, hireDate, hasItems }: { employeeId: string; hireDate: string; hasItems: boolean }) {
  const [state, formAction, pending] = useActionState(createPayItemAction, {})
  const detailsRef = useRef<HTMLDetailsElement>(null)

  // Fold the form away once the item has been added
  useEffect(() => {
    if (state.ok && detailsRef.current) detailsRef.current.open = false
  }, [state.ok])

  const errors = state.fieldErrors ?? {}

  return (
    <div className="flex flex-col gap-3">
      {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}

      <details ref={detailsRef} open={!hasItems} className="rounded-md border border-border">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary">Add a pay item</summary>
        <form action={formAction} className="grid gap-4 border-t border-border p-4 sm:grid-cols-2" noValidate>
          <input type="hidden" name="employeeId" value={employeeId} />
          {state.error && <Alert variant="error" className="sm:col-span-2">{state.error}</Alert>}

          <Field label="Kind" htmlFor="add-pay-kind" error={errors.kind} required>
            <Select id="add-pay-kind" name="kind" defaultValue={state.values?.kind || 'BASIC_SALARY'} aria-invalid={!!errors.kind}>
              {PAY_ITEM_KINDS.map((kind) => (
                <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>
              ))}
            </Select>
          </Field>

          <Field label="Name" htmlFor="add-pay-name" error={errors.name} hint="e.g. House allowance, SACCO. Not needed for basic salary.">
            <Input
              id="add-pay-name"
              name="name"
              maxLength={60}
              defaultValue={state.values?.name}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'add-pay-name-error' : 'add-pay-name-hint'}
              autoComplete="off"
            />
          </Field>

          <Field label="Amount per month (KES)" htmlFor="add-pay-amount" error={errors.amount} hint="Up to 2 decimals, e.g. 85000 or 85000.50" required>
            <Input
              id="add-pay-amount"
              name="amount"
              inputMode="decimal"
              defaultValue={state.values?.amount}
              aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? 'add-pay-amount-error' : 'add-pay-amount-hint'}
              autoComplete="off"
            />
          </Field>

          <Field label="Applies from" htmlFor="add-pay-from" error={errors.effectiveFrom} required>
            <Input
              id="add-pay-from"
              name="effectiveFrom"
              type="date"
              defaultValue={state.values?.effectiveFrom ?? hireDate}
              aria-invalid={!!errors.effectiveFrom}
              aria-describedby={errors.effectiveFrom ? 'add-pay-from-error' : undefined}
            />
          </Field>

          <Field label="Last day it applies" htmlFor="add-pay-to" error={errors.effectiveTo} hint="Leave empty if it continues until further notice.">
            <Input
              id="add-pay-to"
              name="effectiveTo"
              type="date"
              defaultValue={state.values?.effectiveTo}
              aria-invalid={!!errors.effectiveTo}
              aria-describedby={errors.effectiveTo ? 'add-pay-to-error' : 'add-pay-to-hint'}
            />
          </Field>

          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              name="isTaxable"
              defaultChecked={state.values ? state.values.isTaxable === 'on' : true}
              className="h-4 w-4 rounded border-border"
            />
            Taxable <span className="text-muted-foreground">(allowances only)</span>
          </label>

          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add pay item'}</Button>
          </div>
        </form>
      </details>
    </div>
  )
}