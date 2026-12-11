import type { ReactNode } from 'react'
import type { PayrollLine, PayslipDto } from '@payroll/contracts'
import { formatKes } from '../lib/money'
import { periodLabel } from '../lib/period'
import { formatWhen } from '../lib/run-view'

function Row({ label, value, strong, muted, note }: { label: ReactNode; value: string; strong?: boolean; muted?: boolean; note?: string }) {
  return (
    <div className={`flex justify-between gap-4 py-1 text-sm ${strong ? 'font-semibold' : ''} ${muted ? 'text-muted-foreground' : ''}`}>
      <dt>
        {label}
        {note && <span className="ml-2 text-xs font-normal text-muted-foreground">{note}</span>}
      </dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}
const Rule = () => <div className="my-2 border-t border-border" />

function Lines({ lines, minus, markNonTaxable }: { lines: PayrollLine[]; minus?: boolean; markNonTaxable?: boolean }) {
  return lines.map((line, index) => (
    <Row key={`${line.code}-${index}`} label={line.label} note={markNonTaxable && line.isTaxable === false ? 'not taxable' : undefined} value={`${minus ? '− ' : ''}${formatKes(line.amount)}`} />
  ))
}

// A payslip, laid out as the PDF is. It only shows what the payslip says: no arithmetic happens here.
export function PayslipView({ payslip: p }: { payslip: PayslipDto }) {
  const e = p.employee
  const details: [string, string | null][] = [
    ['Employee', e.name],
    ['Employee no', e.number],
    ['Job title', e.jobTitle],
    ['Department', e.department],
    ['KRA PIN', e.kraPin],
    ['NSSF number', e.nssfNumber],
    ['SHA number', e.shaNumber],
  ]
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border p-4">
        <div>
          <h2 className="text-lg font-semibold">{p.employer.name}</h2>
          {p.employer.kraPin && <p className="text-sm text-muted-foreground">KRA PIN {p.employer.kraPin}</p>}
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold uppercase tracking-wide">Payslip</p>
          <p className="text-sm text-muted-foreground">{periodLabel(p.period)}</p>
        </div>
      </div>

      <dl className="grid gap-x-8 gap-y-1 rounded-md border border-border p-4 text-sm sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">Earnings</h3>
        <Lines lines={p.earnings} markNonTaxable />
        <Lines lines={p.reductions} minus />
        <Rule />
        <Row label="Gross pay" value={formatKes(p.grossPay)} strong />
      </dl>

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">Deductions</h3>
        <Lines lines={p.statutory} minus />
        <Row label="Taxable pay" value={formatKes(p.taxablePay)} muted />
        <Row label="Tax on that pay" value={formatKes(p.taxBeforeRelief)} muted />
        <Row label="Personal relief" value={`− ${formatKes(p.personalRelief)}`} muted />
        <Row label="PAYE" value={`− ${formatKes(p.paye)}`} />
        <Lines lines={p.deductions} minus />
        <Rule />
        <Row label="Total deductions" value={`− ${formatKes(p.totalDeductions)}`} strong />
      </dl>

      <dl className="rounded-md border border-border bg-muted/40 p-4">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-base font-semibold">Net pay</dt>
          <dd className="text-xl font-semibold tabular-nums">{formatKes(p.netPay)}</dd>
        </div>
      </dl>

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">Paid by the employer on top (not taken from your pay)</h3>
        <Row label="NSSF (employer share)" value={formatKes(p.employerContributions.nssf)} muted />
        <Row label="Affordable Housing Levy (employer share)" value={formatKes(p.employerContributions.housingLevy)} muted />
      </dl>

      <p className="text-xs text-muted-foreground">Produced from finalized payroll, {formatWhen(p.finalizedAt)}. This is a computer-generated payslip.</p>
    </div>
  )
}