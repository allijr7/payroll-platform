'use client'

import { useActionState, useEffect, useRef } from 'react'
import { Alert, Badge, Button, Field, Input } from '@payroll/ui'
import type { PayrollInputDto } from '@payroll/contracts'
import { formatKes } from '../../../lib/money'
import { INPUT_KIND_LABELS, describeInput } from '../../../lib/payroll-input-display'
import { deletePayrollInputAction, updatePayrollInputAction } from './actions'

export function InputRow({ input, canEdit }: { input: PayrollInputDto; canEdit: boolean }) {
  const [updateState, updateAction, updating] = useActionState(updatePayrollInputAction, {})
  const [deleteState, deleteAction, deleting] = useActionState(deletePayrollInputAction, {})
  const detailsRef = useRef<HTMLDetailsElement>(null)

  // Fold the editor away once a correction has been saved
  useEffect(() => {
    if (updateState.ok && detailsRef.current) detailsRef.current.open = false
  }, [updateState.ok])

  const takesOffPay = input.kind === 'DEDUCTION' || input.kind === 'UNPAID_LEAVE'
  const hasTaxableChoice = !takesOffPay // earnings can be taxable or not; deductions and unpaid leave never are
  const text = describeInput(input)
  const errors = updateState.fieldErrors ?? {}
  const amountId = `edit-amount-${input.id}`
  const descriptionId = `edit-description-${input.id}`

  return (
    <li className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{INPUT_KIND_LABELS[input.kind]}</span>
            {hasTaxableChoice && <Badge variant={input.isTaxable ? 'default' : 'muted'}>{input.isTaxable ? 'Taxable' : 'Not taxable'}</Badge>}
            {input.kind === 'UNPAID_LEAVE' && <Badge variant="muted">Reduces taxable pay</Badge>}
            {input.kind === 'DEDUCTION' && <Badge variant="muted">After tax</Badge>}
          </div>
          {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
        </div>
        <p className="font-semibold tabular-nums">
          {takesOffPay ? '− ' : ''}
          {formatKes(input.amount)}
        </p>
      </div>

      {canEdit && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-start gap-x-4">
            <details ref={detailsRef} className="min-w-64 flex-1">
              <summary className="cursor-pointer text-sm text-primary">Correct</summary>
              <form action={updateAction} className="mt-3 grid gap-4 sm:grid-cols-2" noValidate>
                <input type="hidden" name="id" value={input.id} />
                {hasTaxableChoice && <input type="hidden" name="taxableShown" value="1" />}
                {updateState.error && <Alert variant="error" className="sm:col-span-2">{updateState.error}</Alert>}
                <Field label="Amount (KES)" htmlFor={amountId} error={errors.amount} hint="Corrects the amount by hand.">
                  <Input
                    id={amountId}
                    name="amount"
                    inputMode="decimal"
                    defaultValue={updateState.values?.amount ?? input.amount}
                    aria-invalid={!!errors.amount}
                    aria-describedby={errors.amount ? `${amountId}-error` : `${amountId}-hint`}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Description" htmlFor={descriptionId} error={errors.description}>
                  <Input
                    id={descriptionId}
                    name="description"
                    maxLength={120}
                    defaultValue={updateState.values?.description ?? input.description ?? ''}
                    aria-invalid={!!errors.description}
                  />
                </Field>
                {hasTaxableChoice && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="isTaxable" defaultChecked={input.isTaxable} className="h-4 w-4 rounded border-border" />
                    Taxable
                  </label>
                )}
                <div className="sm:col-span-2">
                  <Button type="submit" size="sm" disabled={updating}>{updating ? 'Saving…' : 'Save correction'}</Button>
                </div>
              </form>
            </details>

            <form
              action={deleteAction}
              onSubmit={(event) => {
                if (!window.confirm(`Delete this ${INPUT_KIND_LABELS[input.kind].toLowerCase()} of ${formatKes(input.amount)} for ${input.employeeName}?`)) {
                  event.preventDefault()
                }
              }}
            >
              <input type="hidden" name="id" value={input.id} />
              <Button type="submit" size="sm" variant="ghost" disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</Button>
            </form>
          </div>

          {updateState.ok && updateState.message && !updateState.error && !updateState.fieldErrors && <Alert variant="success">{updateState.message}</Alert>}
          {deleteState.error && <Alert variant="error">{deleteState.error}</Alert>}
        </div>
      )}
    </li>
  )
}