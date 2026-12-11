'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Alert, Button, Field, Input, Select } from '@payroll/ui'
import type { DepartmentDto } from '@payroll/contracts'
import type { EmployeeField } from '../lib/employee-form'
import type { FormState } from '../lib/forms'

interface TextFieldProps {
  name: EmployeeField
  label: string
  state: FormState
  hint?: string
  type?: 'text' | 'email' | 'date' | 'tel'
  required?: boolean
  placeholder?: string
  maxLength?: number
}

// One labelled input that shows what was typed and any error for it
function TextField({ name, label, state, hint, type = 'text', required, placeholder, maxLength }: TextFieldProps) {
  const error = state.fieldErrors?.[name]
  return (
    <Field label={label} htmlFor={name} hint={hint} error={error} required={required}>
      <Input
        id={name}
        name={name}
        type={type}
        defaultValue={state.values?.[name]}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : hint ? `${name}-hint` : undefined}
        autoComplete="off"
      />
    </Field>
  )
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <legend className="float-left mb-1 w-full">
        <span className="text-base font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{description}</span>
      </legend>
      <div className="clear-both grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  )
}

type EmployeeAction = (previous: FormState, formData: FormData) => Promise<FormState>

interface EmployeeFormProps {
  action: EmployeeAction
  departments: DepartmentDto[]
  submitLabel: string
  pendingLabel: string
  cancelHref: string
  initialValues?: Record<string, string> // when editing: what the employee has now
  employeeId?: string // when editing: which employee
}

// Used for both adding and editing: the fields are the same, only the action and starting values differ.
export function EmployeeForm({ action, departments, submitLabel, pendingLabel, cancelHref, initialValues, employeeId }: EmployeeFormProps) {
  const [state, formAction, pending] = useActionState(action, { values: initialValues })

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      {employeeId && <input type="hidden" name="id" value={employeeId} />}
      {state.error && <Alert variant="error">{state.error}</Alert>}

      <Section title="Identity" description="Used on payslips and statutory returns. Keep it exactly as on the ID.">
        <TextField name="employeeNumber" label="Employee number" state={state} required hint="Your own number, e.g. EMP-001" maxLength={20} />
        <TextField name="nationalId" label="ID number" state={state} required hint="National ID, passport or alien ID" maxLength={12} />
        <TextField name="firstName" label="First name" state={state} required maxLength={60} />
        <TextField name="lastName" label="Last name" state={state} required maxLength={60} />
        <TextField name="dateOfBirth" label="Date of birth" state={state} type="date" />
      </Section>

      <Section title="Statutory numbers" description="Needed for PAYE, NSSF and SHIF returns.">
        <TextField name="kraPin" label="KRA PIN" state={state} required hint="e.g. A012345678Z" maxLength={11} />
        <TextField name="nssfNumber" label="NSSF number" state={state} hint="Digits only" maxLength={15} />
        <TextField name="shaNumber" label="SHA number" state={state} maxLength={20} />
      </Section>

      <Section title="Contact" description="How to reach the employee.">
        <TextField name="email" label="Email" state={state} type="email" />
        <TextField name="phone" label="Phone" state={state} type="tel" hint="e.g. 0712 345 678" />
      </Section>

      <Section title="Employment" description="Where they work and from when.">
        <TextField name="jobTitle" label="Job title" state={state} required maxLength={80} />
        <TextField name="hireDate" label="Hire date" state={state} type="date" required />
        <Field label="Department" htmlFor="departmentId" error={state.fieldErrors?.departmentId}>
          <Select
            id="departmentId"
            name="departmentId"
            defaultValue={state.values?.departmentId ?? ''}
            aria-invalid={!!state.fieldErrors?.departmentId}
            aria-describedby={state.fieldErrors?.departmentId ? 'departmentId-error' : undefined}
          >
            <option value="">No department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </Select>
        </Field>
      </Section>

      <div className="flex items-center gap-3 border-t border-border pt-6">
        <Button type="submit" disabled={pending}>{pending ? pendingLabel : submitLabel}</Button>
        <Button variant="ghost" asChild>
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <p className="ml-auto text-xs text-muted-foreground"><span className="text-destructive">*</span> required</p>
      </div>
    </form>
  )
}
