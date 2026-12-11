import type { Metadata } from 'next'
import Link from 'next/link'
import { can, type ContractDto, type EmployeeDto, type PayItemDto, type PaySummary, type PayrollResult, type UserSummary, canViewReport, type ReportTable } from '@payroll/contracts'
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@payroll/ui'
import { apiRequest } from '../../../../lib/api'
import { requireUser } from '../../../../lib/auth'
import { EmployeeNotFound } from '../../../../components/employee-not-found'
import { buildSections } from '../../../../lib/employee-detail'
import { STATUS_LABELS, STATUS_VARIANTS } from '../../../../lib/format'
import { availableLoginCandidates } from '../../../../lib/login-candidates'
import { LoginCard } from './login-card'
import { StatusCard } from './status-card'
import { ContractsSection } from './contracts-section'
import { PaySection } from './pay-section'
import { periodSchema } from '@payroll/validation'
import { PayrollPreview } from './payroll-preview'
import { failureMessage } from '../../../../lib/failure-message'
import { currentPeriod } from '../../../../lib/period'
import { p9Year } from '../../../../lib/report-view'
import { P9Card } from './p9-card'

export const metadata: Metadata = { title: 'Employee' }

export default async function EmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ saved?: string; period?: string; year?: string }>
}) {
  const user = await requireUser()
  if (!can(user.role, 'employee:read')) {
    return <Alert variant="error">You do not have permission to view employees.</Alert>
  }

  const { id } = await params
  const { saved, period: askedPeriod, year: askedYear } = await searchParams
  const result = await apiRequest<{ employee: EmployeeDto }>(`/employees/${id}`)
  if (!result.ok && result.status === 404) return <EmployeeNotFound />
  if (!result.ok) {
    return <Alert variant="error">{result.status === 0 ? 'The server cannot be reached right now.' : result.error.message}</Alert>
  }

  const employee = result.data.employee
  const canEdit = can(user.role, 'employee:write')
  // Linking a login is an administrator's job: it needs the user-management permission as well
  const canLink = canEdit && can(user.role, 'user:manage')
  // A P9 needs the permission to read reports and to see KRA PINs. It comes from finalized payroll only.
  const p9 = p9Year(askedYear)
  const p9Result = canViewReport(user.role, 'p9') ? await apiRequest<{ table: ReportTable }>(`/employees/${employee.id}/p9`, { query: { year: p9.year } }) : null
  // A failure here only blanks the contracts card; the rest of the page still works
  const contractsResult = await apiRequest<{ contracts: ContractDto[] }>(`/employees/${employee.id}/contracts`)
  const contracts = contractsResult.ok ? contractsResult.data.contracts : null
  // Pay is for the roles that may read it. A failure here only blanks the pay card.
  const canReadPay = can(user.role, 'compensation:read')
  const canEditPay = can(user.role, 'compensation:write')
  const payResult = canReadPay ? await apiRequest<{ items: PayItemDto[]; pay: PaySummary }>(`/employees/${employee.id}/pay-items`) : null
  const payData = payResult && payResult.ok ? payResult.data : null
  // The payroll preview is for the people who prepare and approve payroll. The month comes from the address.
  const canPreview = can(user.role, 'payroll-run:read')
  const parsedPeriod = periodSchema.safeParse(askedPeriod ?? currentPeriod())
  const previewPeriod = parsedPeriod.success ? parsedPeriod.data : currentPeriod()
  const previewResult = canPreview
    ? await apiRequest<{ calculation: PayrollResult }>(`/employees/${employee.id}/payroll`, { query: { period: previewPeriod } })
    : null

  let candidates: UserSummary[] | null = null
  if (canLink && !employee.login) {
    const users = await apiRequest<{ users: UserSummary[] }>('/users')
    candidates = users.ok ? availableLoginCandidates(users.data.users) : null
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <Link href="/employees" className="text-sm text-primary hover:underline">← Back to employees</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{employee.firstName} {employee.lastName}</h1>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono">{employee.employeeNumber}</span>
              <Badge variant={STATUS_VARIANTS[employee.status]}>{STATUS_LABELS[employee.status]}</Badge>
            </p>
          </div>
          {canEdit && (
            <Button asChild>
              <Link href={`/employees/${employee.id}/edit`}>Edit details</Link>
            </Button>
          )}
        </div>
      </div>

      {saved === '1' && <Alert variant="success">Changes saved.</Alert>}

      {canEdit && (
        <StatusCard
          employeeId={employee.id}
          status={employee.status}
          hireDate={employee.hireDate}
          terminationDate={employee.terminationDate}
        />
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {buildSections(employee)
          // administrators get the interactive card below instead of the read-only login section
          .filter((section) => !(canLink && section.title === 'Login account'))
          .map((section) => (
          <Card key={section.title}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-3">
                {section.rows.map((row) => (
                  <div key={row.label} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
                    <dt className="text-sm text-muted-foreground">{row.label}</dt>
                    <dd className={row.muted ? 'text-sm italic text-muted-foreground' : 'text-sm font-medium sm:text-right'}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        ))}
        {canLink && <LoginCard employeeId={employee.id} login={employee.login} candidates={candidates} />}
        <ContractsSection employeeId={employee.id} hireDate={employee.hireDate} contracts={contracts} canEdit={canEdit} />
        {canReadPay && <PaySection employeeId={employee.id} hireDate={employee.hireDate} data={payData} canEdit={canEditPay} />}
        {previewResult && (
          <PayrollPreview
            employeeId={employee.id}
            employeeName={`${employee.firstName} ${employee.lastName}`}
            period={previewPeriod}
            calculation={previewResult.ok ? previewResult.data.calculation : null}
            error={previewResult.ok ? null : failureMessage(previewResult)}
          />
        )}
        {p9Result && (
          <P9Card
            employeeId={employee.id}
            employeeName={`${employee.firstName} ${employee.lastName}`}
            year={p9.year}
            yearWasValid={p9.valid}
            table={p9Result.ok ? p9Result.data.table : null}
            error={p9Result.ok ? null : failureMessage(p9Result)}
          />
        )}
      </div>
    </div>
  )
}
