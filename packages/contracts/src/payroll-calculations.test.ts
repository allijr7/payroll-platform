import { describe, expect, it } from 'vitest'
import {
  DAYS_PER_MONTH_FOR_DAILY_RATE,
  OVERTIME_MULTIPLIERS,
  STANDARD_MONTHLY_HOURS,
  calculateOvertime,
  calculateUnpaidLeave,
} from './payroll-calculations'

describe('the company\'s pay policy', () => {
  it('is what the plain-language summary says it is', () => {
    expect(STANDARD_MONTHLY_HOURS).toBe(225)
    expect(OVERTIME_MULTIPLIERS).toEqual({ NORMAL: '1.5', REST_DAY: '2.0' })
    expect(DAYS_PER_MONTH_FOR_DAILY_RATE).toBe(30)
  })
})

describe('calculateOvertime', () => {
  it.each([
    // basic salary, hours, rate, expected
    ['90000.00', '10', 'NORMAL', '6000.00'], // 90000 / 225 = 400 an hour, x 1.5 x 10
    ['90000.00', '5', 'REST_DAY', '4000.00'], // 400 an hour, x 2 x 5
    ['90000.00', '1', 'NORMAL', '600.00'],
    ['90000.00', '0.5', 'NORMAL', '300.00'],
    ['85000.50', '7.5', 'NORMAL', '4250.03'], // 4250.025 rounds half UP
    ['22500.00', '1', 'NORMAL', '150.00'], // 100 an hour x 1.5
    ['0.00', '10', 'NORMAL', '0.00'],
  ] as const)('basic %s, %s hours, %s -> %s', (basic, hours, rate, expected) => {
    expect(calculateOvertime(basic, hours, rate)).toBe(expected)
  })

  it('pays a rest day at a third more than a normal day for the same hours', () => {
    expect(calculateOvertime('90000.00', '6', 'NORMAL')).toBe('3600.00')
    expect(calculateOvertime('90000.00', '6', 'REST_DAY')).toBe('4800.00')
  })

  it('rounds half a cent up, and anything under half a cent down', () => {
    // 75.00 / 225 = 0.3333 an hour x 1.5 = 0.50 an hour, so 0.01 of an hour is exactly half a cent: up to 0.01
    expect(calculateOvertime('75.00', '0.01', 'NORMAL')).toBe('0.01')
    // 60.00 / 225 x 1.5 = 0.40 an hour, so 0.01 of an hour is 0.4 of a cent: down to nothing
    expect(calculateOvertime('60.00', '0.01', 'NORMAL')).toBe('0.00')
    // 100.00 / 225 x 1.5 = 0.6667 an hour, so 0.01 of an hour is 0.67 of a cent: up to 0.01
    expect(calculateOvertime('100.00', '0.01', 'NORMAL')).toBe('0.01')
  })

  it('stays exact at the largest values, where ordinary numbers would lose digits', () => {
    // 9,999,999,999.99 / 225 x 2 x 300 hours, worked out independently with exact fractions
    expect(calculateOvertime('9999999999.99', '300', 'REST_DAY')).toBe('26666666666.64')
  })
})

describe('calculateUnpaidLeave', () => {
  it.each([
    ['90000.00', '1', '3000.00'], // 90000 / 30 = 3000 a day
    ['90000.00', '0.5', '1500.00'],
    ['90000.00', '2.5', '7500.00'],
    ['85000.50', '2.5', '7083.38'], // 7083.375 rounds half UP
    ['90000.00', '30', '90000.00'], // a whole month unpaid takes off the whole basic salary
    ['30000.00', '0.5', '500.00'],
  ])('basic %s, %s days -> %s', (basic, days, expected) => {
    expect(calculateUnpaidLeave(basic, days)).toBe(expected)
  })

  it('never takes off more than the basic salary, even for 31 days in a 31-day month', () => {
    expect(calculateUnpaidLeave('90000.00', '31')).toBe('90000.00')
    expect(calculateUnpaidLeave('85000.50', '31')).toBe('85000.50')
  })
})