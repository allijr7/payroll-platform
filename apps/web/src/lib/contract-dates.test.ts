import { describe, expect, it } from 'vitest'
import { dayAfter, suggestNextStart } from './contract-dates'

describe('dayAfter', () => {
  it.each([
    ['2026-06-30', '2026-07-01'],
    ['2026-12-31', '2027-01-01'],
    ['2026-02-28', '2026-03-01'], // 2026 is not a leap year
    ['2028-02-28', '2028-02-29'],
    ['2028-02-29', '2028-03-01'],
    ['2026-03-14', '2026-03-15'],
  ])('%s -> %s', (input, expected) => {
    expect(dayAfter(input)).toBe(expected)
  })
})

describe('suggestNextStart', () => {
  const c = (startDate: string, endDate: string | null) => ({ startDate, endDate })

  it('suggests the hire date for a first contract', () => {
    expect(suggestNextStart([], '2026-03-01')).toBe('2026-03-01')
  })

  it('suggests the day after the latest end date', () => {
    expect(suggestNextStart([c('2026-01-01', '2026-06-30')], '2026-01-01')).toBe('2026-07-01')
    expect(suggestNextStart([c('2026-01-01', '2026-06-30'), c('2026-07-01', '2026-12-31')], '2026-01-01')).toBe('2027-01-01')
  })

  it('finds the latest end whatever order the contracts come in', () => {
    expect(suggestNextStart([c('2026-07-01', '2026-12-31'), c('2026-01-01', '2026-06-30')], '2026-01-01')).toBe('2027-01-01')
  })

  it('suggests nothing while a contract is still running without an end date', () => {
    expect(suggestNextStart([c('2026-01-01', '2026-06-30'), c('2026-07-01', null)], '2026-01-01')).toBeNull()
  })
})