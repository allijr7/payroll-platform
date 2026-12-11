import { describe, expect, it } from 'vitest'
import { createPayrollRunSchema, listPayrollRunsQuerySchema, runReasonSchema } from './payroll-runs'

const issues = (schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, input: unknown) => {
  const result = schema.safeParse(input)
  return result.success ? [] : result.error!.issues.map((i) => [i.path[0], i.message])
}

describe('createPayrollRunSchema', () => {
  it('takes a month', () => {
    expect(createPayrollRunSchema.parse({ period: '2026-10' })).toEqual({ period: '2026-10' })
  })
  it('says what is wrong with the month, once', () => {
    expect(issues(createPayrollRunSchema, {})).toEqual([['period', 'Choose a month']])
    expect(issues(createPayrollRunSchema, { period: 'October' })).toEqual([['period', 'Use the format YYYY-MM']])
    expect(issues(createPayrollRunSchema, { period: '2026-13' })).toEqual([['period', 'Use the format YYYY-MM']])
    expect(issues(createPayrollRunSchema, { period: '1999-12' })[0]?.[1]).toContain('Choose a month between')
  })
  it('accepts its own output, and ignores anything else sent', () => {
    const once = createPayrollRunSchema.parse({ period: '2026-10', status: 'FINALIZED', organizationId: 'x' })
    expect(once).toEqual({ period: '2026-10' })
    expect(createPayrollRunSchema.parse(once)).toEqual(once)
  })
})

describe('runReasonSchema', () => {
  it('keeps a trimmed reason', () => {
    expect(runReasonSchema.parse({ reason: '  Overtime figures look wrong  ' })).toEqual({ reason: 'Overtime figures look wrong' })
  })
  it('needs a real reason', () => {
    expect(issues(runReasonSchema, {})).toEqual([['reason', 'Give a reason']])
    expect(issues(runReasonSchema, { reason: '' })).toEqual([['reason', 'Give a reason of at least 3 characters']])
    expect(issues(runReasonSchema, { reason: '  ok ' })).toEqual([['reason', 'Give a reason of at least 3 characters']]) // trimmed, that is 2 letters
    expect(issues(runReasonSchema, { reason: ' bad ' })).toEqual([]) // 3 letters is enough
  })
  it('is not too long', () => {
    expect(issues(runReasonSchema, { reason: 'x'.repeat(300) })).toEqual([])
    expect(issues(runReasonSchema, { reason: 'x'.repeat(301) })).toEqual([['reason', 'The reason can be at most 300 characters']])
  })
  it('accepts its own output', () => {
    const once = runReasonSchema.parse({ reason: ' Wrong month ' })
    expect(runReasonSchema.parse(once)).toEqual(once)
  })
})

describe('listPayrollRunsQuerySchema', () => {
  it('filters by status and month, both optional', () => {
    expect(listPayrollRunsQuerySchema.parse({})).toEqual({})
    expect(listPayrollRunsQuerySchema.parse({ status: 'APPROVED', period: '2026-10' })).toEqual({ status: 'APPROVED', period: '2026-10' })
  })
  it('refuses an unknown status or a bad month', () => {
    expect(issues(listPayrollRunsQuerySchema, { status: 'DONE' })).toEqual([['status', 'Choose a valid status']])
    expect(issues(listPayrollRunsQuerySchema, { period: '10-2026' })).toEqual([['period', 'Use the format YYYY-MM']])
  })
})