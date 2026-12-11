// "2026-10-15" -> "2026-11-01". Raises usually start on the first of a month, so this is the day we
// suggest. Plain text arithmetic: no Date objects, so no time-zone surprises.
export function firstOfNextMonth(date: string): string {
  const [year, month] = date.split('-').map(Number) as [number, number]
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`
}