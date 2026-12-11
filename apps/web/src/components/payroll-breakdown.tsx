import type { ReactNode } from 'react'
import { Alert } from '@payroll/ui'
import type { PayrollLine, PayrollResult } from '@payroll/contracts'
import { formatKes } from '../lib/money'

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

function Lines({ lines, minus }: { lines: PayrollLine[]; minus?: boolean }) {
  return lines.map((line, index) => (
    <Row
      key={`${line.code}-${index}`}
      label={line.label}
      note={line.isTaxable === false ? 'not taxable' : undefined}
      value={`${minus ? '− ' : ''}${formatKes(line.amount)}`}
    />
  ))
}

// One employee's month, laid out like a payslip: pay, statutory deductions and tax, other deductions, net pay,
// and what the employer pays on top. It only displays what the engine worked out: no arithmetic happens here.
// Used for a live preview on the employee page, and for the frozen calculation inside a payroll run.
export function PayrollBreakdown({ calculation: c }: { calculation: PayrollResult }) {
  return (
    <div className="flex flex-col gap-4">
      {c.issues.map((issue) => (
        <Alert key={issue.code} variant={issue.severity === 'ERROR' ? 'error' : 'info'}>{issue.message}</Alert>
      ))}

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">Pay</h3>
        {c.earnings.length === 0 ? <Row label="No earnings this month" value="" muted /> : <Lines lines={c.earnings} />}
        <Lines lines={c.reductions} minus />
        <Rule />
        <Row label="Gross pay" value={formatKes(c.grossPay)} strong />
        <Row label="Taxable gross pay" value={formatKes(c.taxableGross)} muted note="what tax and the contributions are based on" />
      </dl>

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">Statutory deductions and tax</h3>
        {c.statutory.map((line) => (
          <Row
            key={line.code}
            label={line.label}
            note={line.code === 'NSSF' ? `tier I ${formatKes(c.nssf.tierI)}, tier II ${formatKes(c.nssf.tierII)}` : undefined}
            value={`− ${formatKes(line.amount)}`}
          />
        ))}
        <Rule />
        <Row label="Taxable pay" value={formatKes(c.taxablePay)} muted note="after the three deductions above" />
        <Row label="Tax on that pay" value={formatKes(c.taxBeforeRelief)} muted />
        <Row label="Personal relief" value={`− ${formatKes(c.personalRelief)}`} muted />
        <Row label="PAYE" value={`− ${formatKes(c.paye)}`} />
      </dl>

      {c.deductions.length > 0 && (
        <dl className="rounded-md border border-border p-4">
          <h3 className="mb-1 text-sm font-semibold">Other deductions (after tax)</h3>
          <Lines lines={c.deductions} minus />
        </dl>
      )}

      <dl className="rounded-md border border-border bg-muted/40 p-4">
        <Row label="Total deductions" value={`− ${formatKes(c.totalDeductions)}`} />
        <div className="flex items-baseline justify-between gap-4 pt-2">
          <dt className="text-base font-semibold">Net pay</dt>
          <dd className="text-xl font-semibold tabular-nums">{formatKes(c.netPay)}</dd>
        </div>
      </dl>

      <dl className="rounded-md border border-border p-4">
        <h3 className="mb-1 text-sm font-semibold">What the employer pays on top</h3>
        <Row label="NSSF (employer share)" value={formatKes(c.employer.nssf)} />
        <Row label="Affordable Housing Levy (employer share)" value={formatKes(c.employer.housingLevy)} />
        <Rule />
        <Row label="Total" value={formatKes(c.employer.total)} strong />
      </dl>

      <p className="text-xs text-muted-foreground">
        Statutory rates as on {c.ratesDate}. NSSF, SHIF and the housing levy are worked out on taxable gross pay. Insurance relief, pension and other reliefs are not included yet.
      </p>
    </div>
  )
}