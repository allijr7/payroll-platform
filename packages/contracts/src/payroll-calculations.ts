import { formatMoney, parseMoney } from './money'

// ---------------------------------------------------------------------------------------------
// The company's pay policy lives HERE and nowhere else. If the policy changes, change these four
// numbers (and the tests will tell you what moved).
// ---------------------------------------------------------------------------------------------

// The hours in a normal working month, used to turn a monthly salary into an hourly rate.
// 52 hours a week x 52 weeks / 12 months = 225.33, which Kenyan payrolls commonly round to 225.
// (A 45-hour week would be 195.)
export const STANDARD_MONTHLY_HOURS = 225

// Overtime pays the hourly rate times a multiplier: 1.5 on a normal working day, 2 on a rest day or
// public holiday.
export const OVERTIME_MULTIPLIERS = { NORMAL: '1.5', REST_DAY: '2.0' } as const
export type OvertimeRate = keyof typeof OVERTIME_MULTIPLIERS
export const OVERTIME_RATES = Object.keys(OVERTIME_MULTIPLIERS) as OvertimeRate[]

// A day of unpaid leave takes off one day's pay: monthly salary divided by this many days.
export const DAYS_PER_MONTH_FOR_DAILY_RATE = 30

// ---------------------------------------------------------------------------------------------

// All the arithmetic below is done in whole numbers (cents, hundredths of an hour, tenths of a
// multiplier) and with BigInt. A big salary times hours times a multiplier is larger than the largest
// number JavaScript can hold exactly, and BigInt never loses a digit. The one rounding rule is explicit:
// half a cent or more rounds UP, once, at the very end.
function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n)
}

// "7.5" -> 750n (hundredths), "10" -> 1000n. Only ever called with text that passed validation.
function hundredths(text: string): bigint {
  const [whole = '0', fraction = ''] = text.split('.')
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2))
}

// "1.5" -> 15n, "2.0" -> 20n
function tenths(text: string): bigint {
  const [whole = '0', fraction = ''] = text.split('.')
  return BigInt(whole) * 10n + BigInt(fraction.padEnd(1, '0').slice(0, 1))
}

// Pay for overtime hours: (basic salary / standard monthly hours) x multiplier x hours
export function calculateOvertime(basicSalary: string, hours: string, rate: OvertimeRate): string {
  const numerator = BigInt(parseMoney(basicSalary)) * hundredths(hours) * tenths(OVERTIME_MULTIPLIERS[rate])
  const denominator = BigInt(STANDARD_MONTHLY_HOURS) * 100n * 10n
  return formatMoney(Number(divideRoundHalfUp(numerator, denominator)))
}

// What unpaid days take off: (basic salary / days per month) x days, never more than the basic salary itself
export function calculateUnpaidLeave(basicSalary: string, days: string): string {
  const basicCents = BigInt(parseMoney(basicSalary))
  const cents = divideRoundHalfUp(basicCents * hundredths(days), BigInt(DAYS_PER_MONTH_FOR_DAILY_RATE) * 100n)
  return formatMoney(Number(cents > basicCents ? basicCents : cents))
}