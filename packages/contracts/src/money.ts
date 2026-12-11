// Money is handled as WHOLE CENTS. Computers store numbers like 0.1 and 0.2 in a way that cannot be
// exact (0.1 + 0.2 is 0.30000000000000004), which is fine for a graph and wrong for a payslip.
// Whole numbers are exact, so "85000.50" becomes 8500050 cents, we add those, and convert back at the end.
// The amount travels everywhere else as text with exactly two decimals ("85000.50"), never as a JS number.

const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/ // up to 10 digits before the point, up to 2 after

export const isMoney = (text: string): boolean => AMOUNT.test(text)

// "85000.5" -> 8500050
export function parseMoney(text: string): number {
  if (!AMOUNT.test(text)) throw new Error(`Not a valid amount: "${text}"`)
  const [whole = '0', fraction = ''] = text.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

// 8500050 -> "85000.50"
export function formatMoney(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(`Not a valid number of cents: ${cents}`)
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

// Always two decimals: "7" -> "7.00", "007.5" -> "7.50"
export const normalizeMoney = (text: string): string => formatMoney(parseMoney(text))

export const sumMoney = (amounts: string[]): string => formatMoney(amounts.reduce((total, amount) => total + parseMoney(amount), 0))