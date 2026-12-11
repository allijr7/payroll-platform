import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@payroll/ui'
import type { PayItemDto, PayItemKind, PaySummary } from '@payroll/contracts'
import { formatDate } from '../../../../lib/format'
import { formatKes } from '../../../../lib/money'
import { firstOfNextMonth } from '../../../../lib/pay-dates'
import { AddPayItemForm } from './add-pay-item-form'
import { PayItemRow } from './pay-item-row'

const KIND_TITLES: Record<PayItemKind, string> = {
  BASIC_SALARY: 'Basic salary',
  ALLOWANCE: 'Allowances',
  DEDUCTION: 'Deductions',
}
const EMPTY_TEXT: Record<PayItemKind, string> = {
  BASIC_SALARY: 'No basic salary set yet.',
  ALLOWANCE: 'No allowances.',
  DEDUCTION: 'No deductions.',
}

interface Props {
  employeeId: string
  hireDate: string
  data: { items: PayItemDto[]; pay: PaySummary } | null // null: pay could not be loaded
  canEdit: boolean
}

function Line({ label, value, strong, muted }: { label: React.ReactNode; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1 text-sm ${strong ? 'font-semibold' : ''} ${muted ? 'text-muted-foreground' : ''}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function Summary({ pay }: { pay: PaySummary }) {
  return (
    <div className="rounded-md border border-border bg-muted/40 p-4">
      <h3 className="mb-2 text-sm font-semibold">Pay on {formatDate(pay.date)}</h3>
      <dl>
        <Line label="Basic salary" value={pay.basicSalary ? formatKes(pay.basicSalary) : 'Not set'} muted={!pay.basicSalary} />
        {pay.allowances.map((line) => (
          <Line
            key={line.name}
            label={
              <>
                {line.name} {!line.isTaxable && <span className="text-xs text-muted-foreground">(not taxable)</span>}
              </>
            }
            value={formatKes(line.amount)}
          />
        ))}
        <div className="my-1 border-t border-border" />
        <Line label="Gross pay" value={formatKes(pay.grossPay)} strong />
        <Line label="Taxable gross" value={formatKes(pay.taxableGross)} muted />
        {pay.deductions.length > 0 && <div className="my-1 border-t border-border" />}
        {pay.deductions.map((line) => (
          <Line key={line.name} label={line.name} value={`− ${formatKes(line.amount)}`} />
        ))}
        {pay.deductions.length > 0 && <Line label="Total deductions" value={formatKes(pay.totalDeductions)} strong />}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        This is before PAYE, NSSF, SHIF and the housing levy, which are worked out when payroll runs.
      </p>
    </div>
  )
}

export function PaySection({ employeeId, hireDate, data, canEdit }: Props) {
  return (
    <Card className="md:col-span-2">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Pay</CardTitle>
        <CardDescription>
          Basic salary, allowances and deductions, each with the dates it applies. A raise never overwrites the old amount: it ends the day before the new one starts.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {data === null ? (
          <Alert variant="error">Pay could not be loaded right now.</Alert>
        ) : (
          <>
            <Summary pay={data.pay} />

            {(['BASIC_SALARY', 'ALLOWANCE', 'DEDUCTION'] as const).map((kind) => {
              const ofKind = data.items.filter((item) => item.kind === kind)
              const current = ofKind.filter((item) => item.status !== 'ENDED')
              const past = ofKind.filter((item) => item.status === 'ENDED')
              const suggested = firstOfNextMonth(data.pay.date)
              return (
                <section key={kind} className="flex flex-col gap-3">
                  <h3 className="text-sm font-semibold">{KIND_TITLES[kind]}</h3>
                  {current.length === 0 && <p className="text-sm text-muted-foreground">{EMPTY_TEXT[kind]}</p>}
                  {current.length > 0 && (
                    <ul className="flex flex-col gap-3">
                      {current.map((item) => (
                        <PayItemRow key={item.id} item={item} employeeId={employeeId} canEdit={canEdit} suggestedChangeDate={suggested} />
                      ))}
                    </ul>
                  )}
                  {past.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-sm text-muted-foreground">History: earlier and ended ({past.length})</summary>
                      <ul className="mt-3 flex flex-col gap-3">
                        {past.map((item) => (
                          <PayItemRow key={item.id} item={item} employeeId={employeeId} canEdit={canEdit} suggestedChangeDate={suggested} />
                        ))}
                      </ul>
                    </details>
                  )}
                </section>
              )
            })}

            {canEdit && <AddPayItemForm employeeId={employeeId} hireDate={hireDate} hasItems={data.items.length > 0} />}
          </>
        )}
      </CardContent>
    </Card>
  )
}