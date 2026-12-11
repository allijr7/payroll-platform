import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PAYROLL_RUN_STATUS_LABELS, can, type PayrollRunDto, type PayrollRunLineDto, type StatutorySummary } from '@payroll/contracts'
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../../lib/api'
import { requireUser } from '../../../../lib/auth'
import { failureMessage } from '../../../../lib/failure-message'
import { formatKes } from '../../../../lib/money'
import { periodLabel } from '../../../../lib/period'
import { RUN_STATUS_VARIANTS, formatWhen, runActionsFor, runSteps } from '../../../../lib/run-view'
import { RunActions } from './run-actions'
import { reportsFor } from '../../../../lib/report-view'
import { RunReports } from './run-reports'

export const metadata: Metadata = { title: 'Payroll run' }

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

const STEP_STYLES = {
  done: 'border-green-300 bg-green-50',
  current: 'border-primary bg-muted/40',
  upcoming: 'border-border text-muted-foreground',
} as const

export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser()
  if (!can(user.role, 'payroll-run:read')) {
    return <Alert variant="error">You do not have permission to view payroll runs.</Alert>
  }

  const result = await apiRequest<{ run: PayrollRunDto; lines: PayrollRunLineDto[] }>(`/payroll-runs/${id}`)
  if (!result.ok) {
    if (result.status === 404) notFound()
    return <Alert variant="error">{failureMessage(result)}</Alert>
  }
  const { run, lines } = result.data
  const month = periodLabel(run.period)
  const steps = runSteps(run)
  const actions = runActionsFor(run, user)
  const withIssues = lines.filter((line) => line.errorCount > 0 || line.warningCount > 0)
  // Reports and payslips come from a finalized run only, and only for those allowed to have them
  const summaryResult = run.status === 'FINALIZED' && can(user.role, 'report:read') ? await apiRequest<{ summary: StatutorySummary }>(`/payroll-runs/${run.id}/reports/summary`) : null
  const showPayslips = run.status === 'FINALIZED' && can(user.role, 'payslip:read-any')

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <Link href="/payroll-runs" className="text-sm text-muted-foreground hover:underline">← Payroll runs</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">Payroll run: {month}</h1>
          <Badge variant={RUN_STATUS_VARIANTS[run.status]}>{PAYROLL_RUN_STATUS_LABELS[run.status]}</Badge>
        </div>
      </div>

      {run.status === 'CANCELLED' && (
        <Alert variant="error">
          Cancelled by {run.cancelledBy?.email} on {formatWhen(run.cancelledAt)}. Reason: {run.reason}
        </Alert>
      )}
      {run.status === 'DRAFT' && run.reason && (
        <Alert variant="info">Sent back for changes. Reason: {run.reason}. Fix what was asked, calculate again, and resubmit.</Alert>
      )}

      <ol className="grid gap-3 sm:grid-cols-5">
        {steps.map((step, index) => (
          <li key={step.status} className={`rounded-md border p-3 ${STEP_STYLES[step.state]}`}>
            <p className="text-sm font-medium">
              <span className="mr-1">{step.state === 'done' ? '✓' : `${index + 1}.`}</span>
              {step.label}
            </p>
            {step.by && <p className="mt-1 truncate text-xs">{step.by.email}</p>}
            {step.at && <p className="text-xs">{formatWhen(step.at)}</p>}
          </li>
        ))}
      </ol>

      {actions.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">What you can do now</CardTitle>
          </CardHeader>
          <CardContent>
            <RunActions runId={run.id} actions={actions} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Totals</CardTitle>
          <CardDescription>
            {run.calculatedAt ? `Worked out ${formatWhen(run.calculatedAt)}.` : 'Not calculated yet.'} Everyone employed in {month} is included.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Figure label="Employees" value={String(run.totals.employeeCount)} />
            <Figure label="Gross pay" value={formatKes(run.totals.totalGross)} />
            <Figure label="PAYE" value={formatKes(run.totals.totalPaye)} />
            <Figure label="Net pay" value={formatKes(run.totals.totalNet)} />
            <Figure label="Employer cost" value={formatKes(run.totals.totalEmployerCost)} />
          </dl>
        </CardContent>
      </Card>
      {summaryResult && (summaryResult.ok ? <RunReports runId={run.id} summary={summaryResult.data.summary} reports={reportsFor(user.role)} /> : <Alert variant="error">{failureMessage(summaryResult)}</Alert>)}

      {withIssues.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Needs attention</CardTitle>
            <CardDescription>
              {run.totals.errorCount > 0
                ? 'Errors stop the run being submitted. Fix them on the employee, then calculate again.'
                : 'These are for your information.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {withIssues.map((line) => (
                <li key={line.id} className="rounded-md border border-border p-3">
                  <Link href={`/employees/${line.employeeId}`} className="font-medium hover:underline">
                    {line.employeeName} <span className="font-mono text-xs font-normal text-muted-foreground">{line.employeeNumber}</span>
                  </Link>
                  <ul className="mt-2 flex flex-col gap-1">
                    {line.issues.map((issue) => (
                      <li key={issue.code} className="flex items-start gap-2 text-sm">
                        <Badge variant={issue.severity === 'ERROR' ? 'danger' : 'warning'}>{issue.severity === 'ERROR' ? 'Error' : 'Note'}</Badge>
                        <span>{issue.message}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Employees</CardTitle>
          <CardDescription>Choose a name to see how that person&apos;s pay was worked out.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {lines.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {run.calculatedAt ? `Nobody was employed in ${month}.` : 'Calculate the run to see who is in it.'}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>No.</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Gross pay</TableHead>
                  <TableHead className="text-right">PAYE</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                  <TableHead className="text-right">Employer cost</TableHead>
                  <TableHead />
                  {showPayslips && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="font-mono text-xs">{line.employeeNumber}</TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/payroll-runs/${run.id}/employees/${line.employeeId}`} className="hover:underline">{line.employeeName}</Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(line.grossPay)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(line.paye)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(line.netPay)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(line.employerCost)}</TableCell>
                    <TableCell>
                      {line.errorCount > 0 ? <Badge variant="danger">Error</Badge> : line.warningCount > 0 ? <Badge variant="warning">Note</Badge> : null}
                    </TableCell>
                    {showPayslips && (
                      <TableCell className="text-right">
                        <Link href={`/payslips/${run.id}/${line.employeeId}`} className="text-sm underline">Payslip</Link>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}