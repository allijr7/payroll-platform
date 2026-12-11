import { describe, expect, it } from 'vitest'
import { tableToCsv } from './csv'
import { calculatePayroll } from './payroll-engine'
import {
  REPORT_KINDS,
  buildHousingLevySchedule,
  buildNssfSchedule,
  buildP9,
  buildPayeSchedule,
  buildRegister,
  buildShifSchedule,
  buildStatutorySummary,
  canViewReport,
  p9FileName,
  reportFileName,
  type ReportLine,
} from './reports'

const basic = (amount: string, from = '2026-01-01') => ({ kind: 'BASIC_SALARY' as const, name: 'Basic salary', amount, isTaxable: true, effectiveFrom: from, effectiveTo: null })
const sacco = { kind: 'DEDUCTION' as const, name: 'SACCO', amount: '2000.00', isTaxable: false, effectiveFrom: '2026-01-01', effectiveTo: null }
const calc = (items: Parameters<typeof calculatePayroll>[0]['payItems'], period = '2026-10') => calculatePayroll({ period, payItems: items, inputs: [] })

const ann: ReportLine = { employeeNumber: 'EMP-001', employeeName: 'Ann Wanjiru', kraPin: 'A111111111A', nssfNumber: '111', shaNumber: 'S1', calculation: calc([basic('100000.00')]) }
const ben: ReportLine = { employeeNumber: 'EMP-002', employeeName: 'Ben Otieno', kraPin: 'A222222222B', nssfNumber: '222', shaNumber: 'S2', calculation: calc([basic('50000.00')]) }
const lines = [ann, ben]
const col = (table: { columns: { header: string }[] }, header: string) => table.columns.findIndex((c) => c.header === header)

describe('buildRegister', () => {
  const register = buildRegister('2026-10', lines)
  const cell = (row: string[], header: string) => row[col(register, header)]

  it('has a row for each employee with every deduction on it', () => {
    expect(register.rows).toHaveLength(2)
    const row = register.rows[0]!
    expect([cell(row, 'Employee no'), cell(row, 'Name'), cell(row, 'Gross pay'), cell(row, 'NSSF'), cell(row, 'SHIF'), cell(row, 'Housing levy'), cell(row, 'PAYE'), cell(row, 'Net pay')])
      .toEqual(['EMP-001', 'Ann Wanjiru', '100000.00', '6000.00', '2750.00', '1500.00', '19308.35', '70441.65'])
  })

  it('adds the columns up exactly in a TOTAL row', () => {
    const totals = register.totals!
    expect(totals[0]).toBe('TOTAL')
    expect(totals[1]).toBe('')
    expect(cell(totals, 'Gross pay')).toBe('150000.00')
    expect(cell(totals, 'NSSF')).toBe('9000.00')
    expect(cell(totals, 'SHIF')).toBe('4125.00')
    expect(cell(totals, 'Housing levy')).toBe('2250.00')
    expect(cell(totals, 'PAYE')).toBe('25154.20')
    expect(cell(totals, 'Total deductions')).toBe('40529.20')
    expect(cell(totals, 'Net pay')).toBe('109470.80')
    expect(cell(totals, 'Employer NSSF')).toBe('9000.00')
    expect(cell(totals, 'Employer housing levy')).toBe('2250.00')
  })

  it('keeps an employee\'s own deductions separate from the statutory ones', () => {
    const withSacco = buildRegister('2026-10', [{ ...ann, calculation: calc([basic('100000.00'), sacco]) }])
    expect(withSacco.rows[0]![col(withSacco, 'Other deductions')]).toBe('2000.00')
    expect(withSacco.rows[0]![col(withSacco, 'Total deductions')]).toBe('31558.35')
    expect(withSacco.rows[0]![col(withSacco, 'Net pay')]).toBe('68441.65')
  })

  it('writes a CSV whose first lines are the header and the first employee', () => {
    const [header, first, , total] = tableToCsv(register).split('\r\n')
    expect(header).toBe('Employee no,Name,Gross pay,Taxable gross pay,NSSF,SHIF,Housing levy,PAYE,Other deductions,Total deductions,Net pay,Employer NSSF,Employer housing levy')
    expect(first).toBe('EMP-001,Ann Wanjiru,100000.00,100000.00,6000.00,2750.00,1500.00,19308.35,0.00,29558.35,70441.65,6000.00,1500.00')
    expect(total).toBe('TOTAL,,150000.00,150000.00,9000.00,4125.00,2250.00,25154.20,0.00,40529.20,109470.80,9000.00,2250.00')
  })

  it('is just a header and zero totals for a run with nobody in it', () => {
    const empty = buildRegister('2026-10', [])
    expect(empty.rows).toEqual([])
    expect(empty.totals!.slice(2).every((c) => c === '0.00')).toBe(true)
  })
})

describe('the statutory schedules', () => {
  it('PAYE: shows the tax steps for each employee and totals the tax to pay KRA', () => {
    const t = buildPayeSchedule('2026-10', lines)
    expect(t.rows[1]).toEqual(['A222222222B', 'EMP-002', 'Ben Otieno', '50000.00', '3000.00', '1375.00', '750.00', '44875.00', '8245.85', '2400.00', '5845.85'])
    const totals = t.totals!
    expect(totals[col(t, 'Tax before relief')]).toBe('29954.20')
    expect(totals[col(t, 'Personal relief')]).toBe('4800.00')
    expect(totals[col(t, 'PAYE')]).toBe('25154.20') // 29,954.20 less 4,800.00
  })

  it('NSSF: splits each contribution into its tiers, with the employer share', () => {
    const t = buildNssfSchedule('2026-10', lines)
    expect(t.rows[0]).toEqual(['111', 'EMP-001', 'Ann Wanjiru', '100000.00', '540.00', '5460.00', '6000.00', '6000.00', '12000.00'])
    expect(t.rows[1]).toEqual(['222', 'EMP-002', 'Ben Otieno', '50000.00', '540.00', '2460.00', '3000.00', '3000.00', '6000.00'])
    const totals = t.totals!
    expect([totals[col(t, 'Tier I')], totals[col(t, 'Tier II')], totals[col(t, 'Employee contribution')], totals[col(t, 'Employer contribution')], totals[col(t, 'Total')]])
      .toEqual(['1080.00', '7920.00', '9000.00', '9000.00', '18000.00'])
  })

  it('SHIF: shows the base and the contribution', () => {
    const t = buildShifSchedule('2026-10', lines)
    expect(t.rows[0]).toEqual(['S1', 'EMP-001', 'Ann Wanjiru', '100000.00', '2750.00'])
    expect(t.totals![col(t, 'SHIF')]).toBe('4125.00')
  })

  it('Housing levy: shows both shares and what is paid over', () => {
    const t = buildHousingLevySchedule('2026-10', lines)
    expect(t.rows[1]).toEqual(['A222222222B', 'EMP-002', 'Ben Otieno', '50000.00', '750.00', '750.00', '1500.00'])
    const totals = t.totals!
    expect([totals[col(t, 'Employee share')], totals[col(t, 'Employer share')], totals[col(t, 'Total')]]).toEqual(['2250.00', '2250.00', '4500.00'])
  })

  it('leaves a number blank when it is not on file, rather than inventing one', () => {
    const missing: ReportLine = { ...ann, kraPin: null, nssfNumber: null, shaNumber: null }
    expect(buildPayeSchedule('2026-10', [missing]).rows[0]![0]).toBe('')
    expect(buildNssfSchedule('2026-10', [missing]).rows[0]![0]).toBe('')
    expect(buildShifSchedule('2026-10', [missing]).rows[0]![0]).toBe('')
    expect(buildHousingLevySchedule('2026-10', [missing]).rows[0]![0]).toBe('')
  })

  it('writes a CSV that defuses a name starting like a formula', () => {
    const evil: ReportLine = { ...ann, employeeName: '=HYPERLINK("http://evil.example")' }
    expect(tableToCsv(buildShifSchedule('2026-10', [evil]))).toContain('"\'=HYPERLINK(""http://evil.example"")"')
  })
})

describe('buildStatutorySummary', () => {
  it('works out what has to be paid over, to whom, and the employer\'s share', () => {
    const s = buildStatutorySummary('2026-10', lines)
    expect(s).toMatchObject({ period: '2026-10', employeeCount: 2, grossPay: '150000.00', netPay: '109470.80', employerCost: '11250.00', otherDeductions: '0.00' })
    expect(s.remittances).toEqual([
      { code: 'PAYE', label: 'PAYE (income tax)', payableTo: 'KRA', employeeShare: '25154.20', employerShare: '0.00', total: '25154.20' },
      { code: 'NSSF', label: 'NSSF contributions', payableTo: 'NSSF', employeeShare: '9000.00', employerShare: '9000.00', total: '18000.00' },
      { code: 'SHIF', label: 'SHIF contributions', payableTo: 'SHA', employeeShare: '4125.00', employerShare: '0.00', total: '4125.00' },
      { code: 'AHL', label: 'Affordable Housing Levy', payableTo: 'KRA', employeeShare: '2250.00', employerShare: '2250.00', total: '4500.00' },
    ])
  })

  it('agrees with the schedules, to the cent', () => {
    const s = buildStatutorySummary('2026-10', lines)
    const by = (code: string) => s.remittances.find((r) => r.code === code)!.total
    expect(by('PAYE')).toBe(buildPayeSchedule('2026-10', lines).totals![col(buildPayeSchedule('2026-10', lines), 'PAYE')])
    expect(by('NSSF')).toBe(buildNssfSchedule('2026-10', lines).totals![col(buildNssfSchedule('2026-10', lines), 'Total')])
    expect(by('SHIF')).toBe(buildShifSchedule('2026-10', lines).totals![col(buildShifSchedule('2026-10', lines), 'SHIF')])
    expect(by('AHL')).toBe(buildHousingLevySchedule('2026-10', lines).totals![col(buildHousingLevySchedule('2026-10', lines), 'Total')])
  })

  it('does not drift on awkward cents', () => {
    const odd = (basicPay: string): ReportLine => ({ ...ann, calculation: calc([basic(basicPay)]) })
    const s = buildStatutorySummary('2026-10', [odd('85000.50'), odd('85000.51'), odd('85000.49')])
    // each one is rounded to the cent first, then added: SHIF 2,337.51 three times, housing levy 1,275.01 three times
    expect(s.remittances.find((r) => r.code === 'SHIF')!.total).toBe('7012.53')
    expect(s.remittances.find((r) => r.code === 'AHL')!.employeeShare).toBe('3825.03')
  })
})

describe('buildP9', () => {
  const months = [
    { period: '2026-01', calculation: calc([basic('100000.00')], '2026-01') },
    { period: '2026-02', calculation: calc([basic('100000.00')], '2026-02') },
    { period: '2026-03', calculation: calc([basic('100000.00')], '2026-03') },
  ]
  const p9 = buildP9('2026', months)

  it('has twelve rows, January to December, with a blank for each month that has no finalized run', () => {
    expect(p9.rows.map((r) => r[0])).toEqual(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'])
    expect(p9.rows[3]).toEqual(['April', '', '', '', '', '', '', '', '', ''])
    expect(p9.period).toBe('2026')
  })

  it('shows each month with the rates of that month: NSSF went up in February 2026', () => {
    const nssf = col(p9, 'NSSF')
    expect([p9.rows[0]![nssf], p9.rows[1]![nssf], p9.rows[2]![nssf]]).toEqual(['4320.00', '6000.00', '6000.00'])
    const paye = col(p9, 'PAYE')
    expect([p9.rows[0]![paye], p9.rows[1]![paye]]).toEqual(['19812.35', '19308.35'])
  })

  it('shows basic salary separately from gross pay', () => {
    const withAllowance = buildP9('2026', [{ period: '2026-10', calculation: calc([basic('100000.00'), { kind: 'ALLOWANCE', name: 'House', amount: '20000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null }]) }])
    expect(withAllowance.rows[9]![col(withAllowance, 'Basic salary')]).toBe('100000.00')
    expect(withAllowance.rows[9]![col(withAllowance, 'Gross pay')]).toBe('120000.00')
  })

  it('totals only the months that have figures', () => {
    const totals = p9.totals!
    expect(totals[0]).toBe('TOTAL')
    expect(totals[col(p9, 'Gross pay')]).toBe('300000.00')
    expect(totals[col(p9, 'NSSF')]).toBe('16320.00')
    expect(totals[col(p9, 'PAYE')]).toBe('58429.05') // 19,812.35 + 19,308.35 + 19,308.35
  })

  it('writes a CSV with blank cells for the empty months', () => {
    expect(tableToCsv(p9).split('\r\n')[4]).toBe('April,,,,,,,,,')
  })

  it('is all blanks and zero totals for a year with nothing finalized', () => {
    const none = buildP9('2025', [])
    expect(none.rows.every((r) => r.slice(1).every((c) => c === ''))).toBe(true)
    expect(none.totals!.slice(1).every((c) => c === '0.00')).toBe(true)
  })
})

describe('who may see which report', () => {
  const view = (role: Parameters<typeof canViewReport>[0]) => REPORT_KINDS.filter((kind) => canViewReport(role, kind))
  it('lets HR, payroll officers and administrators see all of them', () => {
    for (const role of ['HR_OFFICER', 'PAYROLL_OFFICER', 'ADMIN'] as const) expect(view(role)).toEqual([...REPORT_KINDS])
  })
  it('lets an approver see the register but not the reports that carry KRA PINs and NSSF and SHA numbers', () => {
    expect(view('APPROVER')).toEqual(['register'])
  })
  it('lets a plain employee see none', () => {
    expect(view('EMPLOYEE')).toEqual([])
  })
})

describe('file names', () => {
  it('names each report by kind and month, and the P9 by employee and year', () => {
    expect(reportFileName('register', '2026-10')).toBe('payroll-register-2026-10.csv')
    expect(reportFileName('paye', '2026-10')).toBe('paye-schedule-2026-10.csv')
    expect(reportFileName('nssf', '2026-10')).toBe('nssf-schedule-2026-10.csv')
    expect(reportFileName('shif', '2026-10')).toBe('shif-schedule-2026-10.csv')
    expect(reportFileName('housing-levy', '2026-10')).toBe('housing-levy-schedule-2026-10.csv')
    expect(p9FileName('EMP-001', '2026')).toBe('p9-EMP-001-2026.csv')
  })
  it('cannot be tricked by an odd employee number', () => {
    expect(p9FileName('../x"y', '2026')).toBe('p9----x-y-2026.csv')
  })
})