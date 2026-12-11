import { describe, expect, it } from 'vitest'
import { day, dayBefore, toDate, todayInNairobi } from './dates.js'

describe('toDate / day', () => {
  it('round-trips a date without drifting by a day', () => {
    expect(day(toDate('2026-03-01'))).toBe('2026-03-01')
    expect(day(toDate('2026-12-31'))).toBe('2026-12-31')
  })
  it('passes empty values through', () => {
    expect(toDate(null)).toBeNull()
    expect(day(null)).toBeNull()
  })
})

describe('todayInNairobi', () => {
  it('uses the Kenyan date, which is ahead of UTC', () => {
    // 22:30 UTC on 14 Oct is already 01:30 on 15 Oct in Nairobi
    expect(todayInNairobi(new Date('2026-10-14T22:30:00Z'))).toBe('2026-10-15')
  })
  it('agrees with UTC for most of the day', () => {
    expect(todayInNairobi(new Date('2026-10-15T09:00:00Z'))).toBe('2026-10-15')
  })
  it('switches over at 21:00 UTC', () => {
    expect(todayInNairobi(new Date('2026-10-14T20:59:59Z'))).toBe('2026-10-14')
    expect(todayInNairobi(new Date('2026-10-14T21:00:00Z'))).toBe('2026-10-15')
  })
})

describe('dayBefore', () => {
  it.each([
    ['2026-07-01', '2026-06-30'],
    ['2027-01-01', '2026-12-31'],
    ['2026-03-01', '2026-02-28'],
    ['2028-03-01', '2028-02-29'], // 2028 is a leap year
    ['2026-03-15', '2026-03-14'],
  ])('%s -> %s', (input, expected) => {
    expect(dayBefore(input)).toBe(expected)
  })
})