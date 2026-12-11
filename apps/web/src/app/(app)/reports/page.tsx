import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type PayrollRunDto } from '@payroll/contracts'
import { Alert, Button, Card, CardContent, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { failureMessage } from '../../../lib/failure-message'
import { formatKes } from '../../../lib/money'
import { periodLabel } from '../../../lib/period'
import { reportsFor } from '../../../lib/report-view'
import { formatWhen } from '../../../lib/run-view'

export const metadata: Metadata = { title: 'Reports' }

// Every finalized month, with the reports for it. Reports are only ever made from finalized payroll.
export default async function ReportsPage() {
  const user = await requireUser()
  if (!can(user.role, 'report:read') || !can(user.role, 'payroll-run:read')) {
    return <Alert variant="error">You do not have permission to view reports.</Alert>
  }
  const result = await apiRequest<{ runs: PayrollRunDto[] }>('/payroll-runs', { query: { status: 'FINALIZED' } })
  if (!result.ok) return <Alert variant="error">{failureMessage(result)}</Alert>
  const { runs } = result.data
  const reports = reportsFor(user.role)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Reports</h1>
        <p className="text-sm text-muted-foreground">The payroll register and the PAYE, NSSF, SHIF and housing levy schedules for each finalized month. A P9 is on each employee&apos;s page.</p>
      </div>
      {runs.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No finalized payroll yet. Reports appear here once a month has been finalized.</p>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead><TableHead>Finalized</TableHead><TableHead className="text-right">Employees</TableHead><TableHead className="text-right">Net pay</TableHead><TableHead>Reports</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-medium"><Link href={`/payroll-runs/${run.id}#reports`} className="hover:underline">{periodLabel(run.period)}</Link></TableCell>
                    <TableCell className="text-muted-foreground">{formatWhen(run.finalizedAt)}</TableCell>
                    <TableCell className="text-right tabular-nums">{run.totals.employeeCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(run.totals.totalNet)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {reports.map((report) => (
                          <Button key={report.kind} asChild variant="outline" size="sm"><Link href={`/payroll-runs/${run.id}/reports/${report.kind}`}>{report.label}</Link></Button>
                        ))}
                      </div>
                    </TableCell>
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