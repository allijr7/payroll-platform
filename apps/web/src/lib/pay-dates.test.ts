import { describe, expect, it } from 'vitest'
import { firstOfNextMonth } from './pay-dates'

describe('firstOfNextMonth', () => {
  it.each([
    ['2026-10-15', '2026-11-01'],
    ['2026-01-01', '2026-02-01'],
    ['2026-01-31', '2026-02-01'],
    ['2026-11-30', '2026-12-01'],
    ['2026-12-01', '2027-01-01'],
    ['2026-12-31', '2027-01-01'],
  ])('%s -> %s', (input, expected) => {
    expect(firstOfNextMonth(input)).toBe(expected)
  })
})