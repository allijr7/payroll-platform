import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type PayslipSummaryDto } from '@payroll/contracts'
import { Alert, Button, Card, CardContent, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { failureMessage } from '../../../lib/failure-message'
import { formatKes } from '../../../lib/money'
import { periodLabel } from '../../../lib/period'
import { formatWhen } from '../../../lib/run-view'

export const metadata: Metadata = { title: 'My payslips' }

export default async function MyPayslipsPage() {
  const user = await requireUser()
  if (!can(user.role, 'payslip:read-own')) {
    return <Alert variant="error">You do not have permission to view payslips.</Alert>
  }
  const result = await apiRequest<{ linked: boolean; payslips: PayslipSummaryDto[] }>('/payslips/mine')
  if (!result.ok) return <Alert variant="error">{failureMessage(result)}</Alert>
  const { linked, payslips } = result.data

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">My payslips</h1>
        <p className="text-sm text-muted-foreground">Your pay for each month, once payroll for that month has been finalized.</p>
      </div>

      {!linked && (
        <Alert variant="info">Your login has not been linked to an employee record yet, so there are no payslips to show. Ask HR or an administrator to link it.</Alert>
      )}
      {linked && payslips.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">No payslips yet. They appear here once payroll for a month has been finalized.</p>
      )}

      {payslips.length > 0 && (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Gross pay</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                  <TableHead>Finalized</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {payslips.map((slip) => (
                  <TableRow key={slip.runId}>
                    <TableCell className="font-medium">{periodLabel(slip.period)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatKes(slip.grossPay)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatKes(slip.netPay)}</TableCell>
                    <TableCell className="text-muted-foreground">{formatWhen(slip.finalizedAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button asChild variant="outline" size="sm"><Link href={`/payslips/${slip.runId}/${slip.employeeId}`}>View</Link></Button>
                        {/* A plain link, not Link: this is a file, and the browser should simply download it */}
                        <Button asChild variant="outline" size="sm"><a href={`/payslips/${slip.runId}/${slip.employeeId}/pdf`}>Download PDF</a></Button>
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