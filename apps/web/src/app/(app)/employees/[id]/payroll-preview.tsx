import Link from 'next/link'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@payroll/ui'
import { nextPeriod, previousPeriod, type PayrollResult } from '@payroll/contracts'
import { PayrollBreakdown } from '../../../../components/payroll-breakdown'
import { periodLabel } from '../../../../lib/period'

interface Props {
  employeeId: string
  employeeName: string
  period: string
  calculation: PayrollResult | null // null when it could not be worked out: see error
  error: string | null
}

export function PayrollPreview({ employeeId, employeeName, period, calculation, error }: Props) {
  const here = `/employees/${employeeId}`

  return (
    <Card id="payroll" className="md:col-span-2">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Payroll preview: {periodLabel(period)}</CardTitle>
            <CardDescription>What {employeeName} would be paid for this month, worked out now from the pay and inputs on file. Nothing is saved.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`${here}?period=${previousPeriod(period)}#payroll`}>← {periodLabel(previousPeriod(period))}</Link>
            </Button>
            <form method="get" action={`${here}#payroll`} className="flex items-center gap-2">
              <Input type="month" name="period" defaultValue={period} aria-label="Month" className="h-9 w-44" />
              <Button type="submit" size="sm">Show</Button>
            </form>
            <Button asChild variant="outline" size="sm">
              <Link href={`${here}?period=${nextPeriod(period)}#payroll`}>{periodLabel(nextPeriod(period))} →</Link>
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {error && <Alert variant="error">{error}</Alert>}
        {calculation && <PayrollBreakdown calculation={calculation} />}
      </CardContent>
    </Card>
  )
}