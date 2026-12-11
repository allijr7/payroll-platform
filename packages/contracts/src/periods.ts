// A payroll period is one calendar month, written "2026-10". Plain text, like our dates, so there are
// no Date objects and no time-zone surprises.

export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export const isPeriod = (value: string): boolean => PERIOD_PATTERN.test(value)

// "2026-10" -> "2026-10-01"
export function periodStart(period: string): string {
  return `${period}-01`
}

// "2026-10" -> "2026-10-31", "2026-02" -> "2026-02-28", "2028-02" -> "2028-02-29"
export function periodEnd(period: string): string {
  const [year, month] = period.split('-').map(Number) as [number, number]
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate() // day 0 of next month = last day of this one
  return `${period}-${String(lastDay).padStart(2, '0')}`
}

// "2026-10-15" -> "2026-10"
export function periodOf(date: string): string {
  return date.slice(0, 7)
}

// "2026-12" -> "2027-01", "2026-01" -> "2025-12"
export function nextPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number) as [number, number]
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
}
export function previousPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number) as [number, number]
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
}