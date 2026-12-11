import { describe, expect, it } from 'vitest'
import { describeRange, isActiveOn, rangeStatus, rangesOverlap, type DateRange } from './date-ranges'

const r = (start: string, end: string | null = null): DateRange => ({ start, end })

describe('rangesOverlap', () => {
  it.each([
    ['clearly apart', r('2026-01-01', '2026-03-31'), r('2026-06-01', '2026-08-31'), false],
    ['back to back (next day)', r('2026-01-01', '2026-06-30'), r('2026-07-01', '2026-12-31'), false],
    ['sharing one day', r('2026-01-01', '2026-06-30'), r('2026-06-30', '2026-12-31'), true],
    ['one inside the other', r('2026-01-01', '2026-12-31'), r('2026-03-01', '2026-04-30'), true],
    ['partly overlapping', r('2026-01-01', '2026-06-30'), r('2026-06-15', '2026-09-30'), true],
    ['single-day ranges on the same day', r('2026-05-05', '2026-05-05'), r('2026-05-05', '2026-05-05'), true],
    ['single-day ranges on different days', r('2026-05-05', '2026-05-05'), r('2026-05-06', '2026-05-06'), false],
    ['open-ended starting before a dated one', r('2026-01-01'), r('2027-01-01', '2027-06-30'), true],
    ['open-ended starting after a dated one ends', r('2027-07-01'), r('2026-01-01', '2027-06-30'), false],
    ['two open-ended ranges', r('2026-01-01'), r('2030-01-01'), true],
  ])('%s', (_label, a, b, expected) => {
    expect(rangesOverlap(a, b)).toBe(expected)
    expect(rangesOverlap(b, a)).toBe(expected) // the answer never depends on the order
  })
})

describe('isActiveOn', () => {
  const range = r('2026-03-01', '2026-03-31')
  it('includes the first and last day', () => {
    expect(isActiveOn(range, '2026-03-01')).toBe(true)
    expect(isActiveOn(range, '2026-03-31')).toBe(true)
    expect(isActiveOn(range, '2026-03-15')).toBe(true)
  })
  it('excludes the days either side', () => {
    expect(isActiveOn(range, '2026-02-28')).toBe(false)
    expect(isActiveOn(range, '2026-04-01')).toBe(false)
  })
  it('never runs out when there is no end date', () => {
    expect(isActiveOn(r('2026-03-01'), '2099-01-01')).toBe(true)
    expect(isActiveOn(r('2026-03-01'), '2026-02-28')).toBe(false)
  })
})

describe('rangeStatus', () => {
  it('says upcoming, active or ended', () => {
    expect(rangeStatus(r('2026-06-01', '2026-06-30'), '2026-05-31')).toBe('UPCOMING')
    expect(rangeStatus(r('2026-06-01', '2026-06-30'), '2026-06-01')).toBe('ACTIVE')
    expect(rangeStatus(r('2026-06-01', '2026-06-30'), '2026-06-30')).toBe('ACTIVE')
    expect(rangeStatus(r('2026-06-01', '2026-06-30'), '2026-07-01')).toBe('ENDED')
    expect(rangeStatus(r('2026-06-01'), '2040-01-01')).toBe('ACTIVE')
  })
})

describe('describeRange', () => {
  it('reads naturally with and without an end', () => {
    expect(describeRange(r('2026-01-01', '2026-06-30'))).toBe('2026-01-01 to 2026-06-30')
    expect(describeRange(r('2026-01-01'))).toBe('from 2026-01-01 (no end date)')
  })
})