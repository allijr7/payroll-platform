import type { ContractDto } from '@payroll/contracts'

// "2026-06-30" -> "2026-07-01". Works in UTC so the answer never depends on the computer's time zone.
export function dayAfter(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

// A sensible start date to pre-fill for the NEXT contract: the day after the last one ends, or the hire
// date for a first contract. If a contract has no end date it is still running and has to be ended
// first, so there is nothing sensible to suggest (null).
export function suggestNextStart(contracts: Pick<ContractDto, 'startDate' | 'endDate'>[], hireDate: string): string | null {
  if (contracts.length === 0) return hireDate
  if (contracts.some((contract) => contract.endDate === null)) return null
  const latestEnd = contracts.map((contract) => contract.endDate as string).sort().at(-1)!
  return dayAfter(latestEnd)
}