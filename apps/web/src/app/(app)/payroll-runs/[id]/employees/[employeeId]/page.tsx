import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PAYROLL_RUN_STATUS_LABELS, can, type PayrollResult, type PayrollRunDto, type PayrollRunLineDto } from '@payroll/contracts'
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@payroll/ui'
import { PayrollBreakdown } from '../../../../../../components/payroll-breakdown'
import { apiRequest } from '../../../../../../lib/api'
import { requireUser } from '../../../../../../lib/auth'
import { failureMessage } from '../../../../../../lib/failure-message'
import { periodLabel } from '../../../../../../lib/period'
import { RUN_STATUS_VARIANTS, formatWhen } from '../../../../../../lib/run-view'

export const metadata: Metadata = { title: 'Payroll run: employee' }

export default async function RunEmployeePage({ params }: { params: Promise<{ id: string; employeeId: string }> }) {
  const { id, employeeId } = await params
  const user = await requireUser()
  if (!can(user.role, 'payroll-run:read')) {
    return <Alert variant="error">You do not have permission to view payroll runs.</Alert>
  }

  const [runResult, lineResult] = await Promise.all([
    apiRequest<{ run: PayrollRunDto }>(`/payroll-runs/${id}`),
    apiRequest<{ line: PayrollRunLineDto & { calculation: PayrollResult } }>(`/payroll-runs/${id}/lines/${employeeId}`),
  ])
  if (!runResult.ok) {
    if (runResult.status === 404) notFound()
    return <Alert variant="error">{failureMessage(runResult)}</Alert>
  }
  if (!lineResult.ok) {
    if (lineResult.status === 404) notFound()
    return <Alert variant="error">{failureMessage(lineResult)}</Alert>
  }
  const { run } = runResult.data
  const { line } = lineResult.data

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href={`/payroll-runs/${run.id}`} className="text-sm text-muted-foreground hover:underline">← Payroll run: {periodLabel(run.period)}</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">
            {line.employeeName} <span className="font-mono text-base font-normal text-muted-foreground">{line.employeeNumber}</span>
          </h1>
          <Badge variant={RUN_STATUS_VARIANTS[run.status]}>{PAYROLL_RUN_STATUS_LABELS[run.status]}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{periodLabel(run.period)}</CardTitle>
          <CardDescription>
            This is the calculation exactly as it was worked out {formatWhen(run.calculatedAt)}.
            {run.status === 'FINALIZED' ? ' The run is finalized, so it will never change.' : ' If pay or inputs change, calculate the run again to update it.'}{' '}
            <Link href={`/employees/${line.employeeId}`} className="underline">Open the employee</Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PayrollBreakdown calculation={line.calculation} />
        </CardContent>
      </Card>
    </div>
  )
}