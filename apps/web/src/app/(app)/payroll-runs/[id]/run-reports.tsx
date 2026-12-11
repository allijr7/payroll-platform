import Link from 'next/link'
import type { StatutorySummary } from '@payroll/contracts'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { formatKes } from '../../../../lib/money'
import { periodLabel } from '../../../../lib/period'

interface Props {
  runId: string
  summary: StatutorySummary
  reports: { kind: string; label: string; description: string }[] // only the ones this person may open
}

// What the finalized month comes to, what has to be paid over and to whom, and the reports to download.
export function RunReports({ runId, summary, reports }: Props) {
  return (
    <Card id="reports">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Reports and what to pay over: {periodLabel(summary.period)}</CardTitle>
        <CardDescription>From the finalized run, so these figures never change.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pay over</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">From employees</TableHead>
                <TableHead className="text-right">From the employer</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {summary.remittances.map((r) => (
                <TableRow key={r.code}>
                  <TableCell className="font-medium">{r.label}</TableCell>
                  <TableCell>{r.payableTo}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatKes(r.employeeShare)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatKes(r.employerShare)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatKes(r.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-sm text-muted-foreground">
          {summary.employeeCount} employees. Gross pay {formatKes(summary.grossPay)}, net pay {formatKes(summary.netPay)}. The employer pays {formatKes(summary.employerCost)} on top of pay.
        </p>

        <ul className="flex flex-col gap-3">
          {reports.map((report) => (
            <li key={report.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
              <div>
                <p className="font-medium">{report.label}</p>
                <p className="text-sm text-muted-foreground">{report.description}</p>
              </div>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm"><Link href={`/payroll-runs/${runId}/reports/${report.kind}`}>View</Link></Button>
                {/* A plain link, not Link: this is a file, and the browser should simply download it */}
                <Button asChild variant="outline" size="sm"><a href={`/payroll-runs/${runId}/reports/${report.kind}/csv`}>Download CSV</a></Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}