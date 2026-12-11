import { describe, expect, it } from 'vitest'
import { isPeriod, nextPeriod, periodEnd, periodOf, periodStart, previousPeriod } from './periods'

describe('isPeriod', () => {
  it.each(['2026-01', '2026-12', '1999-06', '2030-09'])('accepts %s', (value) => expect(isPeriod(value)).toBe(true))
  it.each(['', '2026', '2026-1', '2026-13', '2026-00', '2026-10-01', '26-10', 'october', '2026/10', ' 2026-10'])('rejects %j', (value) =>
    expect(isPeriod(value)).toBe(false),
  )
})

describe('periodStart and periodEnd', () => {
  it('gives the first day of the month', () => {
    expect(periodStart('2026-10')).toBe('2026-10-01')
  })

  it.each([
    ['2026-01', '2026-01-31'],
    ['2026-02', '2026-02-28'],
    ['2028-02', '2028-02-29'], // a leap year
    ['2100-02', '2100-02-28'], // divisible by 100 but not 400: not a leap year
    ['2000-02', '2000-02-29'], // divisible by 400: a leap year
    ['2026-04', '2026-04-30'],
    ['2026-12', '2026-12-31'],
  ])('%s ends on %s', (period, last) => {
    expect(periodEnd(period)).toBe(last)
  })
})

describe('periodOf', () => {
  it('names the month a date falls in', () => {
    expect(periodOf('2026-10-15')).toBe('2026-10')
    expect(periodOf('2026-12-31')).toBe('2026-12')
    expect(periodOf('2027-01-01')).toBe('2027-01')
  })
})

describe('nextPeriod and previousPeriod', () => {
  it('step one month, across year boundaries', () => {
    expect(nextPeriod('2026-10')).toBe('2026-11')
    expect(nextPeriod('2026-12')).toBe('2027-01')
    expect(previousPeriod('2026-10')).toBe('2026-09')
    expect(previousPeriod('2026-01')).toBe('2025-12')
  })
  it('undo each other', () => {
    for (const p of ['2026-01', '2026-06', '2026-12']) {
      expect(previousPeriod(nextPeriod(p))).toBe(p)
      expect(nextPeriod(previousPeriod(p))).toBe(p)
    }
  })
})