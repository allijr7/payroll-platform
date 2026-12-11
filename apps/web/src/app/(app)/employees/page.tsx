import type { Metadata } from 'next'
import Link from 'next/link'
import { can, EMPLOYMENT_STATUSES, type EmployeePage } from '@payroll/contracts'
import {
  Alert, Badge, Button, Card, Input, Select,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { formatDate, STATUS_LABELS, STATUS_VARIANTS } from '../../../lib/format'

export const metadata: Metadata = { title: 'Employees' }

const PAGE_SIZE = '15'
type Params = Record<string, string | string[] | undefined>
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser()
  if (!can(user.role, 'employee:read')) {
    return <Alert variant="error">You do not have permission to view employees.</Alert>
  }

  const params = await searchParams
  const canAdd = can(user.role, 'employee:write')
  // Set by the add-employee form after saving. React escapes it when shown.
  const added = first(params.added)?.slice(0, 40)
  const q = first(params.q)?.trim() || undefined
  const status = EMPLOYMENT_STATUSES.find((s) => s === first(params.status))
  const cursor = first(params.cursor)

  const result = await apiRequest<EmployeePage>('/employees', {
    query: { search: q, status, cursor, limit: PAGE_SIZE },
  })
  if (!result.ok) {
    return <Alert variant="error">{result.status === 0 ? 'The server cannot be reached right now.' : result.error.message}</Alert>
  }

  const { employees, nextCursor } = result.data
  const nextHref = (() => {
    if (!nextCursor) return null
    const next = new URLSearchParams()
    if (q) next.set('q', q)
    if (status) next.set('status', status)
    next.set('cursor', nextCursor)
    return `/employees?${next.toString()}`
  })()

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Employees</h1>
          <p className="text-sm text-muted-foreground">People on your payroll</p>
        </div>
        {canAdd && (
          <Button asChild>
            <Link href="/employees/new">Add employee</Link>
          </Button>
        )}
      </div>

      {added && <Alert variant="success">Employee {added} was added.</Alert>}

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label htmlFor="q" className="sr-only">Search employees</label>
          <Input id="q" name="q" placeholder="Search by name or employee number" defaultValue={q} />
        </div>
        <div className="w-44">
          <label htmlFor="status" className="sr-only">Status</label>
          <Select id="status" name="status" defaultValue={status ?? ''}>
            <option value="">All statuses</option>
            {EMPLOYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </Select>
        </div>
        <Button type="submit">Search</Button>
        {(q || status || cursor) && (
          <Button variant="ghost" asChild>
            <Link href="/employees">Clear</Link>
          </Button>
        )}
      </form>

      <Card className="overflow-hidden">
        {employees.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {q || status ? 'No employees match your search.' : 'No employees yet.'}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent even:bg-transparent">
                <TableHead>Number</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Job title</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Hired</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map((employee) => (
                <TableRow key={employee.id}>
                  <TableCell className="font-mono text-xs">{employee.employeeNumber}</TableCell>
                  <TableCell>
                    <Link href={`/employees/${employee.id}`} className="font-medium text-primary hover:underline">
                      {employee.firstName} {employee.lastName}
                    </Link>
                    {employee.email && <p className="text-xs text-muted-foreground">{employee.email}</p>}
                  </TableCell>
                  <TableCell>{employee.jobTitle}</TableCell>
                  <TableCell>{employee.departmentName ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANTS[employee.status]}>{STATUS_LABELS[employee.status]}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(employee.hireDate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {(cursor || nextHref) && (
        <nav className="flex items-center justify-between" aria-label="Pagination">
          {cursor ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/employees${q || status ? `?${new URLSearchParams({ ...(q && { q }), ...(status && { status }) })}` : ''}`}>
                ← First page
              </Link>
            </Button>
          ) : <span />}
          {nextHref && (
            <Button variant="outline" size="sm" asChild>
              <Link href={nextHref}>Next page →</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  )
}
