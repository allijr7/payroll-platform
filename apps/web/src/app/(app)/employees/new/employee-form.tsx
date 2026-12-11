'use client'

import type { DepartmentDto } from '@payroll/contracts'
import { EmployeeForm } from '../../../../components/employee-form'
import { createEmployeeAction } from './actions'

// The "add" version of the shared employee form
export function NewEmployeeForm({ departments }: { departments: DepartmentDto[] }) {
  return (
    <EmployeeForm
      action={createEmployeeAction}
      departments={departments}
      submitLabel="Add employee"
      pendingLabel="Saving…"
      cancelHref="/employees"
    />
  )
}
