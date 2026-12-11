import { describe, expect, it } from 'vitest'
import { employedDuring } from './employed-during'

describe('employedDuring', () => {
  it.each([
    ['hired earlier, still here', '2026-10', '2026-01-15', null, true],
    ['hired during the month', '2026-10', '2026-10-15', null, true],
    ['hired on the first day', '2026-10', '2026-10-01', null, true],
    ['hired on the last day', '2026-10', '2026-10-31', null, true],
    ['hired the day after the month ends', '2026-10', '2026-11-01', null, false],
    ['hired months later', '2026-10', '2027-03-01', null, false],
    ['left during the month', '2026-10', '2026-01-15', '2026-10-15', true],
    ['left on the first day', '2026-10', '2026-01-15', '2026-10-01', true],
    ['left on the last day of the month before', '2026-10', '2026-01-15', '2026-09-30', false],
    ['left long before', '2026-10', '2026-01-15', '2026-03-31', false],
    ['hired and left in the same month', '2026-10', '2026-10-05', '2026-10-20', true],
    ['a February in a leap year, hired on the 29th', '2028-02', '2028-02-29', null, true],
    ['a February that is not a leap year, hired on 1 March', '2026-02', '2026-03-01', null, false],
  ])('%s', (_label, period, hired, left, expected) => {
    expect(employedDuring(period, hired, left)).toBe(expected)
  })
})