'use client'

import { useActionState } from 'react'
import { Alert, Button, Field, Input } from '@payroll/ui'
import type { RunActionView } from '../../../../lib/run-view'
import { approveRunAction, calculateRunAction, cancelRunAction, finalizeRunAction, rejectRunAction, submitRunAction } from '../actions'

const ACTIONS = {
  calculate: calculateRunAction,
  submit: submitRunAction,
  approve: approveRunAction,
  reject: rejectRunAction,
  finalize: finalizeRunAction,
  cancel: cancelRunAction,
} as const

// One button, with a reason box when the step must say why. A step the person is blocked from is shown
// disabled, with the reason, so nobody is left wondering why it is missing.
function ActionForm({ runId, view }: { runId: string; view: RunActionView }) {
  const [state, formAction, pending] = useActionState(ACTIONS[view.action], {})
  const reasonError = state.fieldErrors?.reason
  const reasonId = `reason-${view.action}`

  return (
    <form
      action={formAction}
      noValidate
      className="flex min-w-60 flex-1 flex-col gap-2 rounded-md border border-border p-3"
      onSubmit={(event) => {
        if (view.confirm && !window.confirm(view.confirm)) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={runId} />
      {view.needsReason && !view.disabledReason && (
        <Field label="Reason" htmlFor={reasonId} error={reasonError} required>
          <Input id={reasonId} name="reason" maxLength={300} placeholder="Say why" defaultValue={state.values?.reason} aria-invalid={!!reasonError} autoComplete="off" />
        </Field>
      )}
      <Button
        type="submit"
        variant={view.action === 'cancel' || view.action === 'reject' ? 'outline' : 'default'}
        disabled={pending || !!view.disabledReason}
      >
        {pending ? 'Working…' : view.label}
      </Button>
      {view.disabledReason && <p className="text-sm text-muted-foreground">{view.disabledReason}</p>}
      {state.error && <Alert variant="error">{state.error}</Alert>}
      {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}
    </form>
  )
}

export function RunActions({ runId, actions }: { runId: string; actions: RunActionView[] }) {
  return (
    <div className="flex flex-wrap gap-3">
      {actions.map((view) => (
        <ActionForm key={view.action} runId={runId} view={view} />
      ))}
    </div>
  )
}