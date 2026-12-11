// Dates travel through the API as "YYYY-MM-DD" text, but a date column in the database wants a Date.
export const toDate = (value: string | null): Date | null => (value ? new Date(`${value}T00:00:00.000Z`) : null)
export const day = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null)

// Today's date in Kenya. A contract that starts "today" has started from 00:00 in Nairobi, which
// is 21:00 the evening before in UTC, so asking the server clock for the UTC date would be wrong
// for the first three hours of every Kenyan day. (Later this becomes a setting per organization.)
export function todayInNairobi(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(now)
}

// "2026-07-01" -> "2026-06-30". Done in UTC so the answer never depends on the computer's time zone.
export function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}