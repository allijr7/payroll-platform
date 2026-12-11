import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { REPORTS, canViewReport, type ReportTable } from '@payroll/contracts'
import { Alert, Button } from '@payroll/ui'
import { ReportTableView } from '../../../../../../components/report-table'
import { apiRequest } from '../../../../../../lib/api'
import { requireUser } from '../../../../../../lib/auth'
import { failureMessage } from '../../../../../../lib/failure-message'
import { periodLabel } from '../../../../../../lib/period'
import { isTableKind } from '../../../../../../lib/report-view'

export const metadata: Metadata = { title: 'Report' }

export default async function RunReportPage({ params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params
  if (!isTableKind(kind)) notFound()
  const user = await requireUser()
  if (!canViewReport(user.role, kind)) return <Alert variant="error">You do not have permission to see this report.</Alert>

  const result = await apiRequest<{ run: { id: string; period: string }; table: ReportTable }>(`/payroll-runs/${encodeURIComponent(id)}/reports/${kind}`)
  if (!result.ok) {
    if (result.status === 404) notFound()
    return <Alert variant="error">{failureMessage(result)}</Alert>
  }
  const { run, table } = result.data

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/payroll-runs/${id}#reports`} className="text-sm text-muted-foreground hover:underline">← Payroll run: {periodLabel(run.period)}</Link>
          <h1 className="mt-1 text-2xl font-semibold">{REPORTS[kind].label}: {periodLabel(run.period)}</h1>
          <p className="text-sm text-muted-foreground">{REPORTS[kind].description}. Amounts are in Kenya shillings.</p>
        </div>
        <Button asChild><a href={`/payroll-runs/${encodeURIComponent(id)}/reports/${kind}/csv`}>Download CSV</a></Button>
      </div>
      <ReportTableView table={table} />
    </div>
  )
}