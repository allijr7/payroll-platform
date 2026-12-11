import { describe, expect, it } from 'vitest'
import { formatMoney, isMoney, normalizeMoney, parseMoney, sumMoney } from './money'

describe('parseMoney', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['85000', 8_500_000],
    ['85000.5', 8_500_050],
    ['85000.50', 8_500_050],
    ['0.05', 5],
    ['0.5', 50],
    ['007.25', 725],
    ['9999999999.99', 999_999_999_999],
  ])('%s -> %i cents', (text, cents) => {
    expect(parseMoney(text)).toBe(cents)
  })

  it.each(['', 'abc', '-5', '+5', '1,000', '1.234', '1.', '.5', ' 5', '5 ', '10000000000', '1e3', '0x10', 'NaN'])('rejects %j', (bad) => {
    expect(() => parseMoney(bad)).toThrow()
    expect(isMoney(bad)).toBe(false)
  })
})

describe('formatMoney', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [50, '0.50'],
    [100, '1.00'],
    [8_500_050, '85000.50'],
    [999_999_999_999, '9999999999.99'],
  ])('%i cents -> %s', (cents, text) => {
    expect(formatMoney(cents)).toBe(text)
  })

  it('refuses negatives, fractions of a cent and unsafe numbers', () => {
    expect(() => formatMoney(-1)).toThrow()
    expect(() => formatMoney(1.5)).toThrow()
    expect(() => formatMoney(Number.NaN)).toThrow()
    expect(() => formatMoney(2 ** 53)).toThrow()
  })

  it('round-trips every kind of amount', () => {
    for (const text of ['0.00', '0.01', '12.30', '85000.50', '9999999999.99']) expect(formatMoney(parseMoney(text))).toBe(text)
  })
})

describe('normalizeMoney', () => {
  it('always gives two decimals', () => {
    expect(normalizeMoney('7')).toBe('7.00')
    expect(normalizeMoney('7.5')).toBe('7.50')
    expect(normalizeMoney('007.25')).toBe('7.25')
  })
})

describe('sumMoney', () => {
  it('adds exactly where floating-point numbers would not', () => {
    expect(0.1 + 0.2).not.toBe(0.3) // the problem, for the record
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30')
  })

  it('adds a realistic payslip with no drift', () => {
    expect(sumMoney(['85000.50', '15000.00', '6000.25', '0.25'])).toBe('106001.00')
    expect(sumMoney(Array.from({ length: 100 }, () => '0.01'))).toBe('1.00')
  })

  it('is zero for nothing at all', () => {
    expect(sumMoney([])).toBe('0.00')
  })
})