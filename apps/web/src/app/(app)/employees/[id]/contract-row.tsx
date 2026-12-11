'use client'

import { useActionState, useEffect, useRef } from 'react'
import { Alert, Badge, Button, Field, Input } from '@payroll/ui'
import type { ContractDto } from '@payroll/contracts'
import { CONTRACT_TYPE_LABELS, formatDate, RANGE_STATUS_LABELS, RANGE_STATUS_VARIANTS } from '../../../../lib/format'
import { updateContractAction } from './contract-actions'

// What the end date means for each kind of contract, shown under the box
const END_DATE_HINTS: Record<ContractDto['contractType'], string> = {
  PERMANENT: 'Set this when the employee leaves. Leave it empty to keep the contract open-ended.',
  FIXED_TERM: 'A fixed-term contract always needs an end date.',
  CASUAL: 'Optional.',
  INTERN: 'An internship always needs an end date.',
}

export function ContractRow({ contract, employeeId, canEdit }: { contract: ContractDto; employeeId: string; canEdit: boolean }) {
  const [state, formAction, pending] = useActionState(updateContractAction, {})
  const detailsRef = useRef<HTMLDetailsElement>(null)

  // Fold the editor away once a save has gone through
  useEffect(() => {
    if (state.ok && detailsRef.current) detailsRef.current.open = false
  }, [state.ok])

  const errors = state.fieldErrors ?? {}
  const endId = `edit-endDate-${contract.id}`
  const notesId = `edit-notes-${contract.id}`

  return (
    <li className="rounded-md border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{CONTRACT_TYPE_LABELS[contract.contractType]}</span>
          <Badge variant={RANGE_STATUS_VARIANTS[contract.status]}>{RANGE_STATUS_LABELS[contract.status]}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDate(contract.startDate)} → {contract.endDate ? formatDate(contract.endDate) : 'no end date'}
        </p>
      </div>
      {contract.notes && <p className="mt-2 text-sm">{contract.notes}</p>}

      {canEdit && (
        <details ref={detailsRef} className="mt-3">
          <summary className="cursor-pointer text-sm text-primary">Edit end date or notes</summary>
          <form action={formAction} className="mt-3 grid gap-4 sm:grid-cols-2" noValidate>
            <input type="hidden" name="employeeId" value={employeeId} />
            <input type="hidden" name="contractId" value={contract.id} />
            {state.error && <Alert variant="error" className="sm:col-span-2">{state.error}</Alert>}
            {state.ok && state.message && !state.error && !state.fieldErrors && (
              <Alert variant="success" className="sm:col-span-2">{state.message}</Alert>
            )}
            <Field label="End date" htmlFor={endId} error={errors.endDate} hint={END_DATE_HINTS[contract.contractType]}>
              <Input
                id={endId}
                name="endDate"
                type="date"
                min={contract.startDate}
                defaultValue={state.values?.endDate ?? contract.endDate ?? ''}
                aria-invalid={!!errors.endDate}
                aria-describedby={errors.endDate ? `${endId}-error` : `${endId}-hint`}
              />
            </Field>
            <Field label="Notes" htmlFor={notesId} error={errors.notes}>
              <Input id={notesId} name="notes" maxLength={500} defaultValue={state.values?.notes ?? contract.notes ?? ''} aria-invalid={!!errors.notes} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</Button>
            </div>
          </form>
        </details>
      )}
    </li>
  )
}