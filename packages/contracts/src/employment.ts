import type { RangeStatus } from './date-ranges'

export const CONTRACT_TYPES = ['PERMANENT', 'FIXED_TERM', 'CASUAL', 'INTERN'] as const
export type ContractType = (typeof CONTRACT_TYPES)[number]

export interface ContractDto {
  id: string
  employeeId: string
  contractType: ContractType
  startDate: string // YYYY-MM-DD
  endDate: string | null
  notes: string | null
  status: RangeStatus // worked out from today's date every time it is asked for
}