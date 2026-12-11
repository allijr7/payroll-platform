import { describe, expect, it } from 'vitest'
import { buildPayslip, calculatePayroll, type PayslipDto } from '@payroll/contracts'
import { renderPayslipPdf } from './payslip-pdf.js'

const make = (extraAllowances = 0, name = 'Wanjiru Kamau'): PayslipDto => {
  const payItems = [
    { kind: 'BASIC_SALARY' as const, name: 'Basic salary', amount: '100000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null },
    { kind: 'DEDUCTION' as const, name: 'SACCO', amount: '2000.00', isTaxable: false, effectiveFrom: '2026-01-01', effectiveTo: null },
    ...Array.from({ length: extraAllowances }, (_, i) => ({
      kind: 'ALLOWANCE' as const, name: `Allowance ${i + 1}`, amount: '100.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null,
    })),
  ]
  return buildPayslip({
    run: { id: 'run-1', period: '2026-10', finalizedAt: '2026-11-02T07:00:00.000Z' },
    employer: { name: 'UrbanLink Logistics Ltd', kraPin: 'P051234567X' },
    employee: { id: 'e1', number: 'EMP-001', name, jobTitle: 'Driver', department: 'Operations', kraPin: 'A012345678Z', nssfNumber: '1234567', shaNumber: 'SHA-777' },
    calculation: calculatePayroll({ period: '2026-10', payItems, inputs: [] }),
  })
}
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page(?!s)/g) ?? []).length

describe('renderPayslipPdf', () => {
  it('produces a real PDF of one page for an ordinary payslip', async () => {
    const pdf = await renderPayslipPdf(make())
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.subarray(-8).toString()).toContain('%%EOF')
    expect(pdf.length).toBeGreaterThan(1500)
    expect(pages(pdf)).toBe(1)
  })

  it('is exactly the same file every time for the same payslip', async () => {
    const a = await renderPayslipPdf(make())
    const b = await renderPayslipPdf(make())
    expect(a.equals(b)).toBe(true)
  })

  it('differs when the figures differ', async () => {
    const a = await renderPayslipPdf(make())
    const b = await renderPayslipPdf(make(3))
    expect(a.equals(b)).toBe(false)
  })

  it('carries on to a second page rather than running off the bottom when there are many lines', async () => {
    expect(pages(await renderPayslipPdf(make(60)))).toBeGreaterThanOrEqual(2)
  })

  it('copes with names it cannot draw, and with a missing KRA PIN and job title', async () => {
    const odd = make(0, 'Mūriŭ 李 Ñandi')
    odd.employer.kraPin = null
    odd.employee.kraPin = null
    odd.employee.jobTitle = null
    expect((await renderPayslipPdf(odd)).subarray(0, 5).toString()).toBe('%PDF-')
  })
})