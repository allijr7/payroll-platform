// Dates are "YYYY-MM-DD" text. That format sorts the same way as the dates themselves, so plain
// text comparison (<, >=) is all we need, with no Date objects and no time-zone surprises.

// A stretch of time with a first and last day, both included. No end means "until further notice".
export interface DateRange {
  start: string
  end: string | null
}

export type RangeStatus = 'UPCOMING' | 'ACTIVE' | 'ENDED'

// Two ranges overlap unless one finishes before the other begins.
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  const aEndsFirst = a.end !== null && a.end < b.start
  const bEndsFirst = b.end !== null && b.end < a.start
  return !aEndsFirst && !bEndsFirst
}

// Is the given day inside the range (first and last day included)?
export function isActiveOn(range: DateRange, day: string): boolean {
  return range.start <= day && (range.end === null || day <= range.end)
}

// Where the range stands relative to a day: not started yet, running, or finished.
export function rangeStatus(range: DateRange, today: string): RangeStatus {
  if (today < range.start) return 'UPCOMING'
  if (range.end !== null && range.end < today) return 'ENDED'
  return 'ACTIVE'
}

// "2026-01-01 to 2026-06-30", or "from 2026-01-01 (no end date)"
export function describeRange(range: DateRange): string {
  return range.end ? `${range.start} to ${range.end}` : `from ${range.start} (no end date)`
}