import { describe, expect, it } from 'vitest'
import { formatKes } from './money'

describe('formatKes', () => {
  it.each([
    ['85000.50', 'KES 85,000.50'],
    ['85000.00', 'KES 85,000.00'],
    ['0.05', 'KES 0.05'],
    ['0.00', 'KES 0.00'],
    ['999.99', 'KES 999.99'],
    ['1000.00', 'KES 1,000.00'],
    ['1234567.89', 'KES 1,234,567.89'],
    ['9999999999.99', 'KES 9,999,999,999.99'],
  ])('%s -> %s', (input, expected) => {
    expect(formatKes(input)).toBe(expected)
  })

  it('always shows two decimals, even if given fewer', () => {
    expect(formatKes('7')).toBe('KES 7.00')
    expect(formatKes('7.5')).toBe('KES 7.50')
  })
})