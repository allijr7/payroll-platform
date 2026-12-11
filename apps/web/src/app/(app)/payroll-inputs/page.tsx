import type { Metadata } from 'next'
import Link from 'next/link'
import { can, employedDuring, nextPeriod, previousPeriod, type EmployeeDto, type InputsSummary, type PayrollInputDto } from '@payroll/contracts'
import { periodSchema } from '@payroll/validation'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { formatKes } from '../../../lib/money'
import { groupByEmployee } from '../../../lib/payroll-input-display'
import { currentPeriod, periodLabel } from '../../../lib/period'
import { AddInputForm } from './add-input-form'
import { InputRow } from './input-row'

export const metadata: Metadata = { title: 'Payroll inputs' }

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{formatKes(value)}</dd>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export default async function PayrollInputsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser()
  if (!can(user.role, 'payroll-input:read')) {
    return <Alert variant="error">You do not have permission to view payroll inputs.</Alert>
  }
  const canWrite = can(user.role, 'payroll-input:write')

  // The month comes from the address (?period=2026-10), so it can be bookmarked and shared
  const { period: asked } = await searchParams
  const parsed = periodSchema.safeParse(asked ?? currentPeriod())
  const period = parsed.success ? parsed.data : currentPeriod()
  const badMonth = asked !== undefined && !parsed.success

  const [inputsResult, employeesResult] = await Promise.all([
    apiRequest<{ inputs: PayrollInputDto[]; summary: InputsSummary }>('/payroll-inputs', { query: { period } }),
    canWrite ? apiRequest<{ employees: EmployeeDto[] }>('/employees', { query: { limit: '100' } }) : Promise.resolve(null),
  ])
  if (!inputsResult.ok) {
    return <Alert variant="error">{inputsResult.status === 0 ? 'The server cannot be reached right now.' : inputsResult.error.message}</Alert>
  }
  const { inputs, summary } = inputsResult.data
  const groups = groupByEmployee(inputs)

  // Only people who were employed in that month can be given an input for it
  const employees =
    employeesResult && employeesResult.ok
      ? employeesResult.data.employees
          .filter((employee) => employedDuring(period, employee.hireDate, employee.terminationDate))
          .map((employee) => ({ id: employee.id, label: `${employee.employeeNumber} · ${employee.firstName} ${employee.lastName}` }))
      : []

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Payroll inputs</h1>
          <p className="text-sm text-muted-foreground">Overtime, bonuses, unpaid leave and deductions: the things that change from month to month</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/payroll-inputs?period=${previousPeriod(period)}`}>← {periodLabel(previousPeriod(period))}</Link>
          </Button>
          <form method="get" className="flex items-center gap-2">
            <Input type="month" name="period" defaultValue={period} aria-label="Month" className="h-9 w-44" />
            <Button type="submit" size="sm">Show</Button>
          </form>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payroll-inputs?period=${nextPeriod(period)}`}>{periodLabel(nextPeriod(period))} →</Link>
          </Button>
        </div>
      </div>

      {badMonth && <Alert variant="error">“{asked}” is not a valid month, so {periodLabel(period)} is shown instead.</Alert>}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{periodLabel(period)}</CardTitle>
          <CardDescription>Totals for everyone, before PAYE, NSSF, SHIF and the housing levy.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Figure label="Earnings" value={summary.earnings} />
            <Figure label="Taxable" value={summary.taxableEarnings} hint="part of earnings" />
            <Figure label="Not taxable" value={summary.nonTaxableEarnings} hint="part of earnings" />
            <Figure label="Unpaid leave" value={summary.grossReductions} hint="takes off pay" />
            <Figure label="Deductions" value={summary.deductions} hint="after tax" />
          </dl>
        </CardContent>
      </Card>

      {canWrite && <AddInputForm period={period} employees={employees} />}

      {groups.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No inputs for {periodLabel(period)} yet.</p>
      ) : (
        groups.map((group) => (
          <Card key={group.employeeId}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                <Link href={`/employees/${group.employeeId}`} className="hover:underline">{group.employeeName}</Link>
                <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{group.employeeNumber}</span>
              </CardTitle>
              <CardDescription>
                Earnings {formatKes(group.summary.earnings)}
                {group.summary.grossReductions !== '0.00' && ` · unpaid leave − ${formatKes(group.summary.grossReductions)}`}
                {group.summary.deductions !== '0.00' && ` · deductions − ${formatKes(group.summary.deductions)}`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3">
                {group.inputs.map((input) => (
                  <InputRow key={input.id} input={input} canEdit={canWrite} />
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}