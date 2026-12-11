import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type DepartmentDto, type EmployeeDto } from '@payroll/contracts'
import { Alert, Card, CardContent } from '@payroll/ui'
import { EmployeeNotFound } from '../../../../../components/employee-not-found'
import { apiRequest } from '../../../../../lib/api'
import { requireUser } from '../../../../../lib/auth'
import { EditEmployeeForm } from './edit-employee-form'

export const metadata: Metadata = { title: 'Edit employee' }

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can(user.role, 'employee:write')) {
    return <Alert variant="error">You do not have permission to edit employees.</Alert>
  }

  const { id } = await params
  const [employeeResult, departmentsResult] = await Promise.all([
    apiRequest<{ employee: EmployeeDto }>(`/employees/${id}`),
    apiRequest<{ departments: DepartmentDto[] }>('/departments'),
  ])
  if (!employeeResult.ok && employeeResult.status === 404) return <EmployeeNotFound />
  if (!employeeResult.ok || !departmentsResult.ok) {
    return <Alert variant="error">The employee could not be loaded right now.</Alert>
  }

  const employee = employeeResult.data.employee
  // Offer active departments, plus the current one even if it has since been retired,
  // otherwise saving would quietly move the employee out of it
  const departments = departmentsResult.data.departments.filter((d) => d.isActive || d.id === employee.departmentId)

  const initialValues: Record<string, string> = {
    employeeNumber: employee.employeeNumber,
    firstName: employee.firstName,
    lastName: employee.lastName,
    nationalId: employee.nationalId ?? '',
    kraPin: employee.kraPin ?? '',
    nssfNumber: employee.nssfNumber ?? '',
    shaNumber: employee.shaNumber ?? '',
    dateOfBirth: employee.dateOfBirth ?? '',
    email: employee.email ?? '',
    phone: employee.phone ?? '',
    departmentId: employee.departmentId ?? '',
    jobTitle: employee.jobTitle,
    hireDate: employee.hireDate,
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href={`/employees/${employee.id}`} className="text-sm text-primary hover:underline">← Back to {employee.firstName}</Link>
        <h1 className="mt-2 text-2xl font-semibold">Edit {employee.firstName} {employee.lastName}</h1>
        <p className="text-sm text-muted-foreground">
          Employment status changes (leave, termination) are handled separately.
        </p>
      </div>
      <Card>
        <CardContent className="p-6">
          <EditEmployeeForm employeeId={employee.id} departments={departments} initialValues={initialValues} />
        </CardContent>
      </Card>
    </div>
  )
}
