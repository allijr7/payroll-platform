import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { can, type PayslipDto } from '@payroll/contracts'
import { Alert, Button } from '@payroll/ui'
import { PayslipView } from '../../../../../components/payslip-view'
import { apiRequest } from '../../../../../lib/api'
import { requireUser } from '../../../../../lib/auth'
import { failureMessage } from '../../../../../lib/failure-message'
import { periodLabel } from '../../../../../lib/period'

export const metadata: Metadata = { title: 'Payslip' }

export default async function PayslipPage({ params }: { params: Promise<{ runId: string; employeeId: string }> }) {
  const { runId, employeeId } = await params
  const user = await requireUser()
  if (!can(user.role, 'payslip:read-own') && !can(user.role, 'payslip:read-any')) {
    return <Alert variant="error">You do not have permission to view payslips.</Alert>
  }

  const result = await apiRequest<{ payslip: PayslipDto }>(`/payslips/${encodeURIComponent(runId)}/${encodeURIComponent(employeeId)}`)
  if (!result.ok) {
    if (result.status === 404) notFound()
    return <Alert variant="error">{failureMessage(result)}</Alert>
  }
  const { payslip } = result.data
  // Payroll staff came from the run; an employee came from their own list
  const back = can(user.role, 'payslip:read-any') ? { href: `/payroll-runs/${runId}`, label: `Payroll run: ${periodLabel(payslip.period)}` } : { href: '/payslips', label: 'My payslips' }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={back.href} className="text-sm text-muted-foreground hover:underline">← {back.label}</Link>
          <h1 className="mt-1 text-2xl font-semibold">Payslip: {periodLabel(payslip.period)}</h1>
        </div>
        <Button asChild>
          <a href={`/payslips/${encodeURIComponent(runId)}/${encodeURIComponent(employeeId)}/pdf`}>Download PDF</a>
        </Button>
      </div>
      <PayslipView payslip={payslip} />
    </div>
  )
}