import { periodEnd, periodStart } from './periods'

// Was the person employed at any point during the month? Hired on or before its last day, and
// (if they have left) leaving on or after its first day. Both ends count: someone hired on the 31st,
// or leaving on the 1st, was employed that month.
export function employedDuring(period: string, hireDate: string, terminationDate: string | null): boolean {
  return hireDate <= periodEnd(period) && (terminationDate === null || terminationDate >= periodStart(period))
}