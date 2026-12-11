import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type DepartmentDto } from '@payroll/contracts'
import { Alert, Card, CardContent } from '@payroll/ui'
import { apiRequest } from '../../../../lib/api'
import { requireUser } from '../../../../lib/auth'
import { NewEmployeeForm } from './employee-form'

export const metadata: Metadata = { title: 'Add employee' }

export default async function NewEmployeePage() {
  const user = await requireUser()
  if (!can(user.role, 'employee:write')) {
    return <Alert variant="error">You do not have permission to add employees.</Alert>
  }

  const result = await apiRequest<{ departments: DepartmentDto[] }>('/departments')
  if (!result.ok) {
    return <Alert variant="error">{result.status === 0 ? 'The server cannot be reached right now.' : result.error.message}</Alert>
  }
  // Only active departments can be assigned
  const departments = result.data.departments.filter((department) => department.isActive)

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href="/employees" className="text-sm text-primary hover:underline">← Back to employees</Link>
        <h1 className="mt-2 text-2xl font-semibold">Add employee</h1>
        <p className="text-sm text-muted-foreground">Create a record for someone joining your payroll</p>
      </div>
      <Card>
        <CardContent className="p-6">
          <NewEmployeeForm departments={departments} />
        </CardContent>
      </Card>
    </div>
  )
}
