'use client'

import { useActionState } from 'react'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input } from '@payroll/ui'
import { startRunAction } from './actions'

export function StartRunForm({ defaultPeriod }: { defaultPeriod: string }) {
  const [state, formAction, pending] = useActionState(startRunAction, {})
  const error = state.fieldErrors?.period

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Start a payroll run</CardTitle>
        <CardDescription>
          Pick the month. Everyone who was employed in it is included, and you can calculate it once it is started.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.error && <Alert variant="error">{state.error}</Alert>}
        <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
          <Field label="Month" htmlFor="start-run-period" error={error} required>
            <Input
              id="start-run-period"
              type="month"
              name="period"
              defaultValue={state.values?.period ?? defaultPeriod}
              aria-invalid={!!error}
              className="w-48"
            />
          </Field>
          <Button type="submit" disabled={pending}>{pending ? 'Starting…' : 'Start run'}</Button>
        </form>
      </CardContent>
    </Card>
  )
}