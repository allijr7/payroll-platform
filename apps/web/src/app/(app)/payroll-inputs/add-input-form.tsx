'use client'

import { useActionState, useState } from 'react'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Select } from '@payroll/ui'
import { OVERTIME_RATES, type PayrollInputKind } from '@payroll/contracts'
import { INPUT_KIND_LABELS, OVERTIME_RATE_LABELS } from '../../../lib/payroll-input-display'
import { periodLabel } from '../../../lib/period'
import { createPayrollInputAction } from './actions'

// The order people think of them in: the common ones first
const KINDS: PayrollInputKind[] = ['BONUS', 'COMMISSION', 'OVERTIME', 'EXTRA_EARNING', 'UNPAID_LEAVE', 'DEDUCTION']

const isKind = (value: string | undefined): value is PayrollInputKind => KINDS.includes(value as PayrollInputKind)

export interface EmployeeChoice {
  id: string
  label: string
}

export function AddInputForm({ period, employees }: { period: string; employees: EmployeeChoice[] }) {
  const [state, formAction, pending] = useActionState(createPayrollInputAction, {})
  // Which boxes appear depends on the kind, so the kind is remembered here. After a mistake it starts from
  // the kind that was submitted, so the boxes the error messages belong to are on the screen.
  const [kind, setKind] = useState<PayrollInputKind>(isKind(state.values?.kind) ? state.values.kind : 'BONUS')
  const errors = state.fieldErrors ?? {}

  const showAmount = kind !== 'UNPAID_LEAVE'
  const showTaxable = kind !== 'UNPAID_LEAVE' && kind !== 'DEDUCTION'

  // An error must never vanish just because the box it belongs to is not on the screen: anything that has
  // no box here goes into the red banner instead.
  const boxesOnScreen = new Set([
    'employeeId', 'period', 'kind', 'description',
    ...(showAmount ? ['amount'] : []),
    ...(kind === 'OVERTIME' || kind === 'UNPAID_LEAVE' ? ['quantity'] : []),
    ...(kind === 'OVERTIME' ? ['overtimeRate'] : []),
  ])
  const unplaced = Object.entries(errors).filter(([field]) => !boxesOnScreen.has(field)).map(([, message]) => message)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add an input for {periodLabel(period)}</CardTitle>
        <CardDescription>
          Overtime and unpaid leave are worked out for you from the employee&apos;s basic salary. Everything else is an amount you enter.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.ok && state.message && !state.error && !state.fieldErrors && <Alert variant="success">{state.message}</Alert>}
        {state.error && <Alert variant="error">{state.error}</Alert>}
        {unplaced.length > 0 && <Alert variant="error">{unplaced.join(' ')}</Alert>}
        {employees.length === 0 && <Alert variant="info">No one was employed in {periodLabel(period)}, so there is nobody to add an input for.</Alert>}

        <form action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate>
          <input type="hidden" name="period" value={period} />

          <Field label="Employee" htmlFor="add-input-employee" error={errors.employeeId ?? errors.period} required>
            <Select id="add-input-employee" name="employeeId" defaultValue={state.values?.employeeId ?? ''} aria-invalid={!!(errors.employeeId ?? errors.period)}>
              <option value="">Choose an employee…</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.label}</option>
              ))}
            </Select>
          </Field>

          <Field label="Kind" htmlFor="add-input-kind" error={errors.kind} required>
            <Select id="add-input-kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value as PayrollInputKind)}>
              {KINDS.map((option) => (
                <option key={option} value={option}>{INPUT_KIND_LABELS[option]}</option>
              ))}
            </Select>
          </Field>

          {kind === 'OVERTIME' && (
            <>
              <Field label="Hours worked" htmlFor="add-input-hours" error={errors.quantity} hint="Up to 2 decimals, e.g. 7.5">
                <Input id="add-input-hours" name="quantity" inputMode="decimal" defaultValue={state.values?.quantity} aria-invalid={!!errors.quantity} autoComplete="off" />
              </Field>
              <Field label="Rate" htmlFor="add-input-rate" error={errors.overtimeRate}>
                <Select id="add-input-rate" name="overtimeRate" defaultValue={state.values?.overtimeRate ?? ''} aria-invalid={!!errors.overtimeRate}>
                  <option value="">Choose a rate…</option>
                  {OVERTIME_RATES.map((rate) => (
                    <option key={rate} value={rate}>{OVERTIME_RATE_LABELS[rate]}</option>
                  ))}
                </Select>
              </Field>
            </>
          )}

          {kind === 'UNPAID_LEAVE' && (
            <Field label="Days of unpaid leave" htmlFor="add-input-days" error={errors.quantity} hint="Whole or half days, e.g. 2.5" required>
              <Input id="add-input-days" name="quantity" inputMode="decimal" defaultValue={state.values?.quantity} aria-invalid={!!errors.quantity} autoComplete="off" />
            </Field>
          )}

          {showAmount && (
            <Field
              label={kind === 'OVERTIME' ? 'Or a fixed amount (KES)' : 'Amount (KES)'}
              htmlFor="add-input-amount"
              error={errors.amount}
              hint={kind === 'OVERTIME' ? 'Leave empty if you entered hours and a rate.' : 'Up to 2 decimals, e.g. 5000 or 5000.50'}
              required={kind !== 'OVERTIME'}
            >
              <Input id="add-input-amount" name="amount" inputMode="decimal" defaultValue={state.values?.amount} aria-invalid={!!errors.amount} autoComplete="off" />
            </Field>
          )}

          <Field
            label="Description"
            htmlFor="add-input-description"
            error={errors.description}
            hint={kind === 'EXTRA_EARNING' || kind === 'DEDUCTION' ? 'Required: say what this is for.' : 'Optional. Shown next to the amount.'}
            required={kind === 'EXTRA_EARNING' || kind === 'DEDUCTION'}
            className={showAmount ? undefined : 'sm:col-span-1'}
          >
            <Input id="add-input-description" name="description" maxLength={120} defaultValue={state.values?.description} aria-invalid={!!errors.description} autoComplete="off" />
          </Field>

          {showTaxable && (
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                name="isTaxable"
                defaultChecked={state.values ? state.values.isTaxable === 'on' : true}
                className="h-4 w-4 rounded border-border"
              />
              Taxable
            </label>
          )}

          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending || employees.length === 0}>{pending ? 'Adding…' : 'Add input'}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}