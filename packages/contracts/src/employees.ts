export const EMPLOYMENT_STATUSES = ['ACTIVE', 'ON_LEAVE', 'TERMINATED'] as const
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number]

export interface EmployeeDto {
  id: string
  employeeNumber: string
  firstName: string
  lastName: string
  jobTitle: string
  status: EmploymentStatus
  hireDate: string // YYYY-MM-DD
  terminationDate: string | null
  email: string | null
  phone: string | null
  departmentId: string | null
  departmentName: string | null
  // The login account linked to this employee, if any
  login: { userId: string; email: string } | null
  // false for roles that may not see the fields below; they come back as null
  sensitiveVisible: boolean
  nationalId: string | null
  kraPin: string | null
  nssfNumber: string | null
  shaNumber: string | null
  dateOfBirth: string | null
}

export interface EmployeePage {
  employees: EmployeeDto[]
  nextCursor: string | null
}
