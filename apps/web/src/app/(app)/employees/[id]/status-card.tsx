'use client'

import { useActionState, useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input } from '@payroll/ui'
import type { EmploymentStatus } from '@payroll/contracts'
import { availableTransitions } from '../../../../lib/employee-status'
import { formatDate, STATUS_LABELS, STATUS_VARIANTS } from '../../../../lib/format'
import { changeStatusAction } from './actions'

interface Props {
  employeeId: string
  status: EmploymentStatus
  hireDate: string
  terminationDate: string | null
}

export function StatusCard({ employeeId, status, hireDate, terminationDate }: Props) {
  const [state, formAction, pending] = useActionState(changeStatusAction, {})
  const [terminating, setTerminating] = useState(false)

  // Close the termination form once the change has gone through
  useEffect(() => {
    if (state.ok) setTerminating(false)
  }, [state.ok])

  const transitions = availableTransitions(status)
  const dateError = state.fieldErrors?.terminationDate

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Employment status</CardTitle>
        <CardDescription className="flex items-center gap-2">
          <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>
          {status === 'TERMINATED' && terminationDate && <span>since {formatDate(terminationDate)}</span>}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.ok && !state.error && !state.fieldErrors && <Alert variant="success">Status updated.</Alert>}
        {state.error && <Alert variant="error">{state.error}</Alert>}

        <div className="flex flex-wrap gap-2">
          {transitions.map((transition) =>
            transition.needsDate ? (
              !terminating && (
                <Button key={transition.to} type="button" variant="outline" onClick={() => setTerminating(true)}>
                  {transition.label}
                </Button>
              )
            ) : (
              <form key={transition.to} action={formAction}>
                <input type="hidden" name="id" value={employeeId} />
                <input type="hidden" name="status" value={transition.to} />
                <Button type="submit" variant="outline" disabled={pending}>{transition.label}</Button>
              </form>
            ),
          )}
        </div>

        {terminating && (
          <form action={formAction} className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4" noValidate>
            <input type="hidden" name="id" value={employeeId} />
            <input type="hidden" name="status" value="TERMINATED" />
            <p className="text-sm">
              The employee will be marked as terminated from the date you choose. If this was a mistake you can reinstate them afterwards.
            </p>
            <Field label="Termination date" htmlFor="terminationDate" error={dateError} hint={`Cannot be before the hire date (${formatDate(hireDate)})`} required>
              <Input
                id="terminationDate"
                name="terminationDate"
                type="date"
                min={hireDate}
                defaultValue={state.values?.terminationDate}
                aria-invalid={!!dateError}
                aria-describedby={dateError ? 'terminationDate-error' : 'terminationDate-hint'}
                className="max-w-56"
                autoFocus
              />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" variant="destructive" disabled={pending}>{pending ? 'Saving…' : 'Confirm termination'}</Button>
              <Button type="button" variant="ghost" onClick={() => setTerminating(false)}>Cancel</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
