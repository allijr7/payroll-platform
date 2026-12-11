import { describe, expect, it } from 'vitest'
import { calculateHousingLevy, calculateNssf, calculatePaye, calculateShif } from './statutory'
import { ratesOn } from './statutory-rates'

const r = ratesOn('2026-10-15')

describe('NSSF', () => {
  it.each([
    // pay, employee (= employer), tier I, tier II
    ['100000.00', '6000.00', '540.00', '5460.00'], // 6% of 100,000; tier I is 6% of the 9,000 lower limit
    ['9000.00', '540.00', '540.00', '0.00'], // exactly at the lower limit: all tier I
    ['5000.00', '300.00', '300.00', '0.00'], // below it
    ['30000.00', '1800.00', '540.00', '1260.00'],
    ['108000.00', '6480.00', '540.00', '5940.00'], // exactly at the upper limit: the maximum
    ['500000.00', '6480.00', '540.00', '5940.00'], // above it: still the maximum
    ['0.00', '0.00', '0.00', '0.00'],
  ])('pay %s -> %s, tier I %s, tier II %s', (pay, total, one, two) => {
    expect(calculateNssf(pay, r.nssf)).toEqual({ employee: total, employer: total, tierI: one, tierII: two })
  })

  it('rounds half a cent up', () => {
    expect(calculateNssf('10000.08', r.nssf).employee).toBe('600.00') // 600.0048
    expect(calculateNssf('10000.09', r.nssf).employee).toBe('600.01') // 600.0054
  })
})

describe('SHIF', () => {
  it.each([
    ['100000.00', '2750.00'],
    ['30000.00', '825.00'],
    ['10909.00', '300.00'], // 2.75% is 299.9975, below the minimum
    ['10910.00', '300.03'], // exactly 300.025: half a cent rounds UP, and it is now above the minimum
    ['10000.00', '300.00'], // 275, so the minimum applies
    ['1.00', '300.00'], // even a tiny wage pays the minimum
    ['0.00', '0.00'], // but no pay means no contribution
    ['1000000.00', '27500.00'], // no maximum
    ['85000.50', '2337.51'], // 2337.51375
  ])('pay %s -> %s', (pay, expected) => {
    expect(calculateShif(pay, r.shif)).toBe(expected)
  })
})

describe('Affordable Housing Levy', () => {
  it.each([
    ['100000.00', '1500.00'],
    ['85000.50', '1275.01'], // 1275.0075
    ['1000000.00', '15000.00'], // no maximum
    ['0.00', '0.00'],
  ])('pay %s -> %s from each side', (pay, expected) => {
    expect(calculateHousingLevy(pay, r.housingLevy)).toEqual({ employee: expected, employer: expected })
  })
})

describe('PAYE', () => {
  it.each([
    // taxable pay, tax before relief, PAYE
    ['0.00', '0.00', '0.00'],
    ['24000.00', '2400.00', '0.00'], // the first band is exactly cancelled by the relief
    ['32333.00', '4483.25', '2083.25'], // 2,400 + 8,333 at 25%
    ['26925.00', '3131.25', '731.25'],
    ['89750.00', '21708.35', '19308.35'], // 100,000 gross, after NSSF, SHIF and the housing levy
    ['500000.00', '144783.35', '142383.35'], // top of the 30% band
    ['800000.00', '242283.35', '239883.35'], // top of the 32.5% band
    ['951020.00', '295140.35', '292740.35'], // into the 35% band
    ['8950.00', '895.00', '0.00'], // relief is bigger than the tax: no negative PAYE
  ])('taxable pay %s -> tax %s, PAYE %s', (taxable, before, paye) => {
    const result = calculatePaye(taxable, r.paye)
    expect(result.taxBeforeRelief).toBe(before)
    expect(result.paye).toBe(paye)
  })

  it('uses the relief only up to the tax there was', () => {
    expect(calculatePaye('8950.00', r.paye)).toEqual({ taxBeforeRelief: '895.00', personalRelief: '895.00', paye: '0.00' })
    expect(calculatePaye('89750.00', r.paye)).toEqual({ taxBeforeRelief: '21708.35', personalRelief: '2400.00', paye: '19308.35' })
  })

  it('changes by 30 cents for every extra shilling in the 30% band, with no rounding drift', () => {
    const at = (value: string) => Number(calculatePaye(value, r.paye).paye)
    expect(at('90000.00') - at('89999.00')).toBeCloseTo(0.3, 2)
    expect(at('500001.00') - at('500000.00')).toBeCloseTo(0.325, 2)
  })
})