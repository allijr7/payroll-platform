import { describe, expect, it } from 'vitest'
import { describeNotification } from './describe.js'

const RUN = '0199a000-0000-7000-8000-0000000000f1'
const EMP = '0199a000-0000-7000-8000-0000000000e1'

describe('describeNotification: a payslip is ready', () => {
  it('names the month and links to that payslip', () => {
    expect(describeNotification({ kind: 'PAYSLIP_READY', period: '2026-10', runId: RUN, employeeId: EMP })).toEqual({
      title: 'Your payslip for October 2026 is ready',
      body: 'Payroll for October 2026 has been finalized. You can view and download your payslip.',
      href: `/payslips/${RUN}/${EMP}`,
    })
  })

  it('always links to a path inside the app', () => {
    expect(describeNotification({ kind: 'PAYSLIP_READY', period: '2026-01', runId: RUN, employeeId: EMP }).href).toMatch(/^\/[^/]/)
  })

  it('says it plainly, and links to the list, if the details are missing', () => {
    const fallback = { title: 'Your payslip is ready', body: 'Payroll has been finalized. You can view and download your payslip.', href: '/payslips' }
    expect(describeNotification({ kind: 'PAYSLIP_READY', period: null, runId: RUN, employeeId: EMP })).toEqual(fallback)
    expect(describeNotification({ kind: 'PAYSLIP_READY', period: '2026-10', runId: null, employeeId: EMP })).toEqual(fallback)
    expect(describeNotification({ kind: 'PAYSLIP_READY', period: '2026-10', runId: RUN, employeeId: null })).toEqual(fallback)
  })

  it('never mentions an amount', () => {
    const text = JSON.stringify(describeNotification({ kind: 'PAYSLIP_READY', period: '2026-10', runId: RUN, employeeId: EMP }))
    expect(text).not.toMatch(/KES|\d+\.\d{2}/)
  })
})

describe('describeNotification: a payroll run needs attention', () => {
  const run = (kind: 'RUN_SUBMITTED' | 'RUN_APPROVED' | 'RUN_SENT_BACK', period: string | null = '2026-10', runId: string | null = RUN) => describeNotification({ kind, period, runId, employeeId: null })

  it('says a run is waiting for approval, and links to the run', () => {
    expect(run('RUN_SUBMITTED')).toEqual({
      title: 'Payroll for October 2026 is waiting for your approval',
      body: 'It has been submitted for approval. Review it, then approve it or send it back with a reason.',
      href: `/payroll-runs/${RUN}`,
    })
  })

  it('says a run is ready to finalize', () => {
    expect(run('RUN_APPROVED').title).toBe('Payroll for October 2026 is ready to finalize')
    expect(run('RUN_APPROVED').href).toBe(`/payroll-runs/${RUN}`)
  })

  it('says a run was sent back, and points at the run, where the reason is shown', () => {
    expect(run('RUN_SENT_BACK').title).toBe('Payroll for October 2026 was sent back')
    expect(run('RUN_SENT_BACK').body).toContain('to see why')
    expect(run('RUN_SENT_BACK').href).toBe(`/payroll-runs/${RUN}`)
  })

  it('links to the list of runs, plainly, if the details are missing', () => {
    for (const kind of ['RUN_SUBMITTED', 'RUN_APPROVED', 'RUN_SENT_BACK'] as const) {
      expect(run(kind, null).href).toBe('/payroll-runs')
      expect(run(kind, '2026-10', null).href).toBe('/payroll-runs')
      expect(run(kind, null).title).toMatch(/^A payroll run /)
    }
  })

  it('never mentions an amount or a person', () => {
    for (const kind of ['RUN_SUBMITTED', 'RUN_APPROVED', 'RUN_SENT_BACK'] as const) {
      expect(JSON.stringify(run(kind))).not.toMatch(/KES|\d+\.\d{2}|@/)
    }
  })
})