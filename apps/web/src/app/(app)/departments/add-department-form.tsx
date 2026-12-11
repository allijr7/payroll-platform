'use client'

import { useActionState } from 'react'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from '@payroll/ui'
import { createDepartmentAction } from './actions'

export function AddDepartmentForm() {
  const [state, formAction, pending] = useActionState(createDepartmentAction, {})

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a department</CardTitle>
        <CardDescription>Names must be unique. Departments are retired, never deleted, so history stays intact.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-wrap items-start gap-3" noValidate>
          <div className="min-w-56 flex-1">
            <Label htmlFor="new-department" className="sr-only">Department name</Label>
            <Input
              id="new-department"
              name="name"
              placeholder="e.g. Finance"
              maxLength={120}
              defaultValue={state.values?.name}
              aria-invalid={!!state.fieldErrors?.name}
              aria-describedby={state.fieldErrors?.name ? 'new-department-error' : undefined}
            />
            {state.fieldErrors?.name && (
              <p id="new-department-error" className="mt-1.5 text-sm text-destructive">{state.fieldErrors.name}</p>
            )}
          </div>
          <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add department'}</Button>
        </form>
        {state.error && <Alert variant="error" className="mt-3">{state.error}</Alert>}
        {state.ok && !state.error && !state.fieldErrors && <Alert variant="success" className="mt-3">Department added.</Alert>}
      </CardContent>
    </Card>
  )
}
