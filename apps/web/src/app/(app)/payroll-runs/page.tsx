import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type PayrollRunDto } from '@payroll/contracts'
import { PAYROLL_RUN_STATUS_LABELS } from '@payroll/contracts'
import { Alert, Badge, Card, CardContent, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { failureMessage } from '../../../lib/failure-message'
import { formatKes } from '../../../lib/money'
import { currentPeriod, periodLabel } from '../../../lib/period'
import { RUN_STATUS_VARIANTS } from '../../../lib/run-view'
import { StartRunForm } from './start-run-form'

export const metadata: Metadata = { title: 'Payroll runs' }

export default async function PayrollRunsPage() {
  const user = await requireUser()
  if (!can(user.role, 'payroll-run:read')) {
    return <Alert variant="error">You do not have permission to view payroll runs.</Alert>
  }
  const result = await apiRequest<{ runs: PayrollRunDto[] }>('/payroll-runs')
  if (!result.ok) return <Alert variant="error">{failureMessage(result)}</Alert>
  const { runs } = result.data

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Payroll runs</h1>
        <p className="text-sm text-muted-foreground">One run for each month: calculate it, send it for approval, then lock it for good.</p>
      </div>

      {can(user.role, 'payroll-run:prepare') && <StartRunForm defaultPeriod={currentPeriod()} />}

      {runs.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No payroll runs yet.</p>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Employees</TableHead>
                  <TableHead className="text-right">Gross pay</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                  <TableHead>Prepared by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-medium">
                      <Link href={`/payroll-runs/${run.id}`} className="hover:underline">{periodLabel(run.period)}</Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={RUN_STATUS_VARIANTS[run.status]}>{PAYROLL_RUN_STATUS_LABELS[run.status]}</Badge>
                        {run.totals.errorCount > 0 && run.status !== 'CANCELLED' && (
                          <Badge variant="danger">{run.totals.errorCount} with errors</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{run.totals.employeeCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(run.totals.totalGross)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(run.totals.totalNet)}</TableCell>
                    <TableCell className="text-muted-foreground">{run.preparedBy.email}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}