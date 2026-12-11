'use client'

import { useActionState, useEffect, useRef } from 'react'
import { Alert, Button, Field, Input, Select } from '@payroll/ui'
import { CONTRACT_TYPES } from '@payroll/contracts'
import { CONTRACT_TYPE_LABELS } from '../../../../lib/format'
import { createContractAction } from './contract-actions'

interface Props {
  employeeId: string
  suggestedStart: string | null // null while a contract with no end date is still running
  hasContracts: boolean
}

export function AddContractForm({ employeeId, suggestedStart, hasContracts }: Props) {
  const [state, formAction, pending] = useActionState(createContractAction, {})
  const detailsRef = useRef<HTMLDetailsElement>(null)

  // Fold the form away once the contract has been added
  useEffect(() => {
    if (state.ok && detailsRef.current) detailsRef.current.open = false
  }, [state.ok])

  const errors = state.fieldErrors ?? {}

  return (
    <div className="flex flex-col gap-3">
      {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}
      {suggestedStart === null && (
        <Alert variant="info">
          One of these contracts has no end date, so it is still running. End it first (Edit end date or notes), then add the next one.
        </Alert>
      )}

      <details ref={detailsRef} open={!hasContracts} className="rounded-md border border-border">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary">Add a contract</summary>
        <form action={formAction} className="grid gap-4 border-t border-border p-4 sm:grid-cols-2" noValidate>
          <input type="hidden" name="employeeId" value={employeeId} />
          {state.error && <Alert variant="error" className="sm:col-span-2">{state.error}</Alert>}

          <Field label="Type" htmlFor="add-contractType" error={errors.contractType} required>
            <Select id="add-contractType" name="contractType" defaultValue={state.values?.contractType || 'PERMANENT'} aria-invalid={!!errors.contractType}>
              {CONTRACT_TYPES.map((type) => (
                <option key={type} value={type}>{CONTRACT_TYPE_LABELS[type]}</option>
              ))}
            </Select>
          </Field>

          <Field label="Start date" htmlFor="add-startDate" error={errors.startDate} hint={suggestedStart ? 'Pre-filled: the day after the last contract ends.' : undefined} required>
            <Input
              id="add-startDate"
              name="startDate"
              type="date"
              defaultValue={state.values?.startDate ?? suggestedStart ?? ''}
              aria-invalid={!!errors.startDate}
              aria-describedby={errors.startDate ? 'add-startDate-error' : suggestedStart ? 'add-startDate-hint' : undefined}
            />
          </Field>

          <Field label="End date" htmlFor="add-endDate" error={errors.endDate} hint="Leave empty for a permanent contract. Fixed-term contracts and internships need one.">
            <Input
              id="add-endDate"
              name="endDate"
              type="date"
              defaultValue={state.values?.endDate}
              aria-invalid={!!errors.endDate}
              aria-describedby={errors.endDate ? 'add-endDate-error' : 'add-endDate-hint'}
            />
          </Field>

          <Field label="Notes" htmlFor="add-notes" error={errors.notes}>
            <Input id="add-notes" name="notes" maxLength={500} defaultValue={state.values?.notes} aria-invalid={!!errors.notes} />
          </Field>

          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add contract'}</Button>
          </div>
        </form>
      </details>
    </div>
  )
}