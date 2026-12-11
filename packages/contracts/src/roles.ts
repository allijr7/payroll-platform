export const USER_ROLES = ['ADMIN', 'HR_OFFICER', 'PAYROLL_OFFICER', 'APPROVER', 'EMPLOYEE'] as const
export type UserRole = (typeof USER_ROLES)[number]
