const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

// "2026-10" -> "October 2026"
export function monthLabel(period: string): string {
  const [year, month] = period.split('-') as [string, string]
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`
}

// "85000.50" -> "KES 85,000.50". Done on the text itself, so the amount is never turned into a number.
export function kes(amount: string): string {
  const [whole = '0', fraction = ''] = amount.split('.')
  return `KES ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`
}

// The standard PDF fonts can only draw basic Latin letters. A name like "Mūriŭ" is written with the nearest plain
// letters ("Muriu") rather than as a blank or the wrong character. (The real name is untouched everywhere else.)
export function pdfSafe(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7E]/g, '?')
}

// "2026-11-02T07:00:00.000Z" -> "2 Nov 2026". The date it was in Nairobi.
export function nairobiDate(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)).split('-')
  const [year, month, day] = parts as [string, string, string]
  return `${Number(day)} ${MONTH_NAMES[Number(month) - 1]!.slice(0, 3)} ${year}`
}