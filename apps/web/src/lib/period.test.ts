import { describe, expect, it } from 'vitest'
import { currentPeriod, periodLabel } from './period'

describe('periodLabel', () => {
  it.each([
    ['2026-01', 'January 2026'],
    ['2026-09', 'September 2026'], // always "September", never "Sept"
    ['2026-10', 'October 2026'],
    ['2026-12', 'December 2026'],
  ])('%s -> %s', (period, label) => {
    expect(periodLabel(period)).toBe(label)
  })
})

describe('currentPeriod', () => {
  it('names the month in Kenya, which is three hours ahead of UTC', () => {
    expect(currentPeriod(new Date('2026-10-15T09:00:00Z'))).toBe('2026-10')
    expect(currentPeriod(new Date('2026-10-31T20:59:59Z'))).toBe('2026-10')
    expect(currentPeriod(new Date('2026-10-31T21:00:00Z'))).toBe('2026-11') // already 1 November in Nairobi
    expect(currentPeriod(new Date('2026-12-31T22:00:00Z'))).toBe('2027-01')
  })
})