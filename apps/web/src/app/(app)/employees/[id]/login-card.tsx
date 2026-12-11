'use client'

import { useActionState } from 'react'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Select } from '@payroll/ui'
import type { UserSummary } from '@payroll/contracts'
import { candidateLabel } from '../../../../lib/login-candidates'
import { linkLoginAction, unlinkLoginAction } from './actions'

interface Props {
  employeeId: string
  login: { userId: string; email: string } | null
  candidates: UserSummary[] | null // null: the list of users could not be loaded
}

export function LoginCard({ employeeId, login, candidates }: Props) {
  const [linkState, linkAction, linking] = useActionState(linkLoginAction, {})
  const [unlinkState, unlinkAction, unlinking] = useActionState(unlinkLoginAction, {})

  // Show a confirmation only for whichever of the two happened most recently
  const message =
    linkState.ok && (!unlinkState.ok || linkState.ok > unlinkState.ok) ? 'Login linked.' : unlinkState.ok ? 'Login unlinked.' : null
  const problem = linkState.error ?? unlinkState.error
  const choiceError = linkState.fieldErrors?.userId

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Login account</CardTitle>
        <CardDescription>
          A linked login lets this person sign in and, later, see their own payslips.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {message && !problem && <Alert variant="success">{message}</Alert>}
        {problem && <Alert variant="error">{problem}</Alert>}

        {login ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Signs in as <span className="font-medium">{login.email}</span>
            </p>
            <form
              action={unlinkAction}
              onSubmit={(event) => {
                if (!window.confirm(`Unlink ${login.email}? They will no longer be connected to this employee record.`)) {
                  event.preventDefault()
                }
              }}
            >
              <input type="hidden" name="id" value={employeeId} />
              <Button type="submit" variant="outline" disabled={unlinking}>{unlinking ? 'Unlinking…' : 'Unlink login'}</Button>
            </form>
          </div>
        ) : candidates === null ? (
          <Alert variant="error">The list of user accounts could not be loaded.</Alert>
        ) : candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No login linked, and there are no free user accounts to link. Every active user already belongs to an employee.
          </p>
        ) : (
          <form action={linkAction} className="flex flex-wrap items-start gap-3" noValidate>
            <input type="hidden" name="id" value={employeeId} />
            <Field label="Link an existing user account" htmlFor="userId" error={choiceError} className="min-w-64 flex-1">
              <Select
                id="userId"
                name="userId"
                defaultValue={linkState.values?.userId ?? ''}
                aria-invalid={!!choiceError}
                aria-describedby={choiceError ? 'userId-error' : undefined}
              >
                <option value="">Choose a user…</option>
                {candidates.map((user) => (
                  <option key={user.id} value={user.id}>{candidateLabel(user)}</option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={linking} className="mt-[1.625rem]">{linking ? 'Linking…' : 'Link login'}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
