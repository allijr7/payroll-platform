'use client'

import { useActionState, useEffect, useState } from 'react'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Select } from '@payroll/ui'
import { USER_ROLES } from '@payroll/contracts'
import { ROLE_LABELS } from '../../../lib/format'
import { generatePassword } from '../../../lib/password-generator'
import { createUserAction } from './actions'

export function CreateUserForm() {
  const [state, formAction, pending] = useActionState(createUserAction, {})
  // The password box is controlled so that "Generate" can fill it in
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)

  // After a successful save, forget the password right away
  useEffect(() => {
    if (state.ok) {
      setPassword('')
      setVisible(false)
    }
  }, [state.ok])

  const errors = state.fieldErrors ?? {}

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create a user</CardTitle>
        <CardDescription>Someone who can sign in to this system. Link them to an employee record afterwards if they are on the payroll.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}
        {state.error && <Alert variant="error">{state.error}</Alert>}

        <form action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate autoComplete="off">
          <Field label="Email" htmlFor="user-email" error={errors.email} required>
            <Input
              id="user-email"
              name="email"
              type="email"
              defaultValue={state.values?.email}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'user-email-error' : undefined}
              autoComplete="off"
            />
          </Field>

          <Field label="Role" htmlFor="user-role" error={errors.role} required>
            <Select id="user-role" name="role" defaultValue={state.values?.role || 'EMPLOYEE'} aria-invalid={!!errors.role}>
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </Select>
          </Field>

          <Field
            label="Password"
            htmlFor="user-password"
            error={errors.password}
            hint="At least 12 characters. Copy it before you save: it is not shown again."
            required
            className="sm:col-span-2"
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="user-password"
                name="password"
                type={visible ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'user-password-error' : 'user-password-hint'}
                autoComplete="new-password"
                className="min-w-56 flex-1 font-mono"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPassword(generatePassword())
                  setVisible(true) // show it, so it can be copied before saving
                }}
              >
                Generate
              </Button>
              <Button type="button" variant="ghost" onClick={() => setVisible((v) => !v)} aria-pressed={visible}>
                {visible ? 'Hide' : 'Show'}
              </Button>
            </div>
          </Field>

          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create user'}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
