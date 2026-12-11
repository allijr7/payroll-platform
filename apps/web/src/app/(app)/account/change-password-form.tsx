'use client'

import { useActionState, useEffect, useState } from 'react'
import { Alert, Button, Field, Input } from '@payroll/ui'
import { generatePassword } from '../../../lib/password-generator'
import { changePasswordAction } from './actions'

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState(changePasswordAction, {})
  // Controlled boxes, so they can be cleared after a successful change and filled by "Generate"
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (state.ok) {
      setCurrent('')
      setNext('')
      setConfirm('')
      setVisible(false)
    }
  }, [state.ok])

  const errors = state.fieldErrors ?? {}
  const type = visible ? 'text' : 'password'

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}
      {state.error && <Alert variant="error">{state.error}</Alert>}

      <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword} required>
        <Input
          id="currentPassword"
          name="currentPassword"
          type={type}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          aria-invalid={!!errors.currentPassword}
          aria-describedby={errors.currentPassword ? 'currentPassword-error' : undefined}
          autoComplete="current-password"
        />
      </Field>

      <Field
        label="New password"
        htmlFor="newPassword"
        error={errors.newPassword}
        hint="At least 12 characters, and different from your current one."
        required
      >
        <Input
          id="newPassword"
          name="newPassword"
          type={type}
          value={next}
          onChange={(event) => setNext(event.target.value)}
          aria-invalid={!!errors.newPassword}
          aria-describedby={errors.newPassword ? 'newPassword-error' : 'newPassword-hint'}
          autoComplete="new-password"
        />
      </Field>

      <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword} required>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type={type}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-invalid={!!errors.confirmPassword}
          aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
          autoComplete="new-password"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>{pending ? 'Changing…' : 'Change password'}</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const generated = generatePassword()
            setNext(generated)
            setConfirm(generated)
            setVisible(true) // show it, so it can be copied into a password manager first
          }}
        >
          Generate one
        </Button>
        <Button type="button" variant="ghost" onClick={() => setVisible((v) => !v)} aria-pressed={visible}>
          {visible ? 'Hide passwords' : 'Show passwords'}
        </Button>
      </div>
    </form>
  )
}