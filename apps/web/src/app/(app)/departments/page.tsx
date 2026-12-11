import type { Metadata } from 'next'
import { can, type DepartmentDto } from '@payroll/contracts'
import { Alert, Card, Table, TableBody, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { AddDepartmentForm } from './add-department-form'
import { DepartmentRow } from './department-row'

export const metadata: Metadata = { title: 'Departments' }

export default async function DepartmentsPage() {
  const user = await requireUser()
  if (!can(user.role, 'employee:read')) {
    return <Alert variant="error">You do not have permission to view departments.</Alert>
  }
  const canManage = can(user.role, 'department:manage')

  const result = await apiRequest<{ departments: DepartmentDto[] }>('/departments')
  if (!result.ok) {
    return <Alert variant="error">{result.status === 0 ? 'The server cannot be reached right now.' : result.error.message}</Alert>
  }
  const { departments } = result.data

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Departments</h1>
        <p className="text-sm text-muted-foreground">How your organization is divided up</p>
      </div>

      {canManage && <AddDepartmentForm />}

      <Card className="overflow-hidden">
        {departments.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            No departments yet.{canManage ? ' Add the first one above.' : ''}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent even:bg-transparent">
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                {canManage && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {departments.map((department) => (
                <DepartmentRow key={department.id} department={department} canManage={canManage} />
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}
