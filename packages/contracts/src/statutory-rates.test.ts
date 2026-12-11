import { describe, expect, it } from 'vitest'
import { FIRST_SUPPORTED_PERIOD, NSSF_LIMITS, PAYE_RULES, isSupportedPeriod, ratesOn } from './statutory-rates'

describe('ratesOn: the rates that applied on a day', () => {
  it('uses the NSSF limits of the year in force, switching on 1 February', () => {
    expect(ratesOn('2025-01-31').nssf).toEqual({ lowerEarningsLimit: '7000.00', upperEarningsLimit: '36000.00' })
    expect(ratesOn('2025-02-01').nssf).toEqual({ lowerEarningsLimit: '8000.00', upperEarningsLimit: '72000.00' })
    expect(ratesOn('2026-01-31').nssf.upperEarningsLimit).toBe('72000.00')
    expect(ratesOn('2026-02-01').nssf).toEqual({ lowerEarningsLimit: '9000.00', upperEarningsLimit: '108000.00' })
    expect(ratesOn('2026-10-15').nssf.upperEarningsLimit).toBe('108000.00')
  })

  it('gives the other rules as they stand', () => {
    const rates = ratesOn('2026-10-15')
    expect(rates.shif).toEqual({ rateBp: 275, minimum: '300.00' })
    expect(rates.housingLevy).toEqual({ employeeBp: 150, employerBp: 150 })
    expect(rates.paye.personalRelief).toBe('2400.00')
    expect(rates.paye.bands.map((b) => [b.upTo, b.rateBp])).toEqual([
      ['24000.00', 1000], ['32333.00', 2500], ['500000.00', 3000], ['800000.00', 3250], [null, 3500],
    ])
  })

  it('refuses a month before the first one it supports, and says so', () => {
    expect(isSupportedPeriod('2024-12')).toBe(false)
    expect(isSupportedPeriod(FIRST_SUPPORTED_PERIOD)).toBe(true)
    expect(() => ratesOn('2024-12-31')).toThrow('from 2025-01 onwards')
  })
})

describe('the rate tables themselves', () => {
  it('list their entries oldest first, so "the latest one that has started" is always the last match', () => {
    for (const table of [NSSF_LIMITS, PAYE_RULES]) {
      const dates = table.map((entry) => entry.effectiveFrom)
      expect(dates).toEqual([...dates].sort())
    }
  })

  it('make each NSSF year\'s limits larger than the last', () => {
    for (let i = 1; i < NSSF_LIMITS.length; i++) {
      expect(Number(NSSF_LIMITS[i]!.value.upperEarningsLimit)).toBeGreaterThan(Number(NSSF_LIMITS[i - 1]!.value.upperEarningsLimit))
      expect(Number(NSSF_LIMITS[i]!.value.lowerEarningsLimit)).toBeGreaterThan(Number(NSSF_LIMITS[i - 1]!.value.lowerEarningsLimit))
    }
  })

  it('have PAYE bands that rise and end with an open-ended one', () => {
    const bands = PAYE_RULES.at(-1)!.value.bands
    const limits = bands.slice(0, -1).map((b) => Number(b.upTo))
    expect(limits).toEqual([...limits].sort((a, b) => a - b))
    expect(bands.at(-1)!.upTo).toBeNull()
    const rates = bands.map((b) => b.rateBp)
    expect(rates).toEqual([...rates].sort((a, b) => a - b))
  })
})