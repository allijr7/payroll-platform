import { formatMoney, parseMoney } from './money'
import { BASIS_POINTS, NSSF_RATE_BP, type HousingLevyRule, type NssfLimits, type PayeRule, type ShifRule } from './statutory-rates'

// Money is whole cents and the arithmetic is BigInt, so a big salary times a rate never loses a digit.
// Every figure below is rounded to the cent ONCE, at the end, with half a cent rounding up.
const cents = (amount: string) => BigInt(parseMoney(amount))
const text = (value: bigint) => formatMoney(Number(value))
const smaller = (a: bigint, b: bigint) => (a < b ? a : b)
const larger = (a: bigint, b: bigint) => (a > b ? a : b)

function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n)
}

// A rate (in basis points) of an amount, to the nearest cent
function rateOf(amountCents: bigint, rateBp: number): bigint {
  return divideRoundHalfUp(amountCents * BigInt(rateBp), BASIS_POINTS)
}

export interface NssfResult {
  employee: string
  employer: string
  tierI: string // the part on pay up to the lower limit
  tierII: string // the part on pay above it, up to the upper limit
}

// 6% of pay up to the upper earnings limit, from the employee and again from the employer
export function calculateNssf(base: string, limits: NssfLimits): NssfResult {
  const baseCents = cents(base)
  const counted = smaller(baseCents, cents(limits.upperEarningsLimit))
  const total = rateOf(counted, NSSF_RATE_BP)
  const tierI = rateOf(smaller(baseCents, cents(limits.lowerEarningsLimit)), NSSF_RATE_BP)
  return { employee: text(total), employer: text(total), tierI: text(tierI), tierII: text(total - tierI) }
}

// 2.75% of gross pay, but never less than the minimum (unless there is no pay at all)
export function calculateShif(base: string, rule: ShifRule): string {
  const baseCents = cents(base)
  if (baseCents === 0n) return '0.00'
  return text(larger(rateOf(baseCents, rule.rateBp), cents(rule.minimum)))
}

export interface HousingLevyResult {
  employee: string
  employer: string
}

export function calculateHousingLevy(base: string, rule: HousingLevyRule): HousingLevyResult {
  const baseCents = cents(base)
  return { employee: text(rateOf(baseCents, rule.employeeBp)), employer: text(rateOf(baseCents, rule.employerBp)) }
}

export interface PayeResult {
  taxBeforeRelief: string
  personalRelief: string // the relief actually used: never more than the tax there was
  paye: string
}

// Each slice of taxable pay is taxed at its own band's rate, the slices are added up, and the personal
// relief comes off the total (tax cannot go below zero). Added up as exact fractions of a cent, then rounded once.
export function calculatePaye(taxablePay: string, rule: PayeRule): PayeResult {
  const taxable = cents(taxablePay)
  let lower = 0n
  let weighted = 0n // cents x basis points
  for (const band of rule.bands) {
    if (taxable <= lower) break
    const upper = band.upTo === null ? taxable : smaller(taxable, cents(band.upTo))
    weighted += (upper - lower) * BigInt(band.rateBp)
    lower = upper
  }
  const tax = divideRoundHalfUp(weighted, BASIS_POINTS)
  const relief = smaller(cents(rule.personalRelief), tax)
  return { taxBeforeRelief: text(tax), personalRelief: text(relief), paye: text(tax - relief) }
}