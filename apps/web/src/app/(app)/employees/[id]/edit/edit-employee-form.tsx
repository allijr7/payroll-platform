'use client'

import type { DepartmentDto } from '@payroll/contracts'
import { EmployeeForm } from '../../../../../components/employee-form'
import { updateEmployeeAction } from './actions'

// The "edit" version of the shared employee form
export function EditEmployeeForm({
  employeeId,
  departments,
  initialValues,
}: {
  employeeId: string
  departments: DepartmentDto[]
  initialValues: Record<string, string>
}) {
  return (
    <EmployeeForm
      action={updateEmployeeAction}
      departments={departments}
      employeeId={employeeId}
      initialValues={initialValues}
      submitLabel="Save changes"
      pendingLabel="Saving…"
      cancelHref={`/employees/${employeeId}`}
    />
  )
}
