const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

// "2026-10" -> "October 2026". Month names are written out here rather than taken from Intl, so the
// same words appear on every computer.
export function periodLabel(period: string): string {
  const [year, month] = period.split('-') as [string, string]
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`
}

// The month it is in Kenya right now. Kenya is three hours ahead of UTC, so for the first three hours of
// the 1st of a month the server's own clock would still say last month.
export function currentPeriod(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(now).slice(0, 7)
}