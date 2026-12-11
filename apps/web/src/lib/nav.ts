import { can, type Permission, type UserRole } from '@payroll/contracts'

export interface NavItem {
  href: string
  label: string
  icon: 'users' | 'building' | 'shield' | 'calendar' | 'banknote' | 'chart' | 'receipt' | 'bell'
}

// permission: null means everyone who is signed in
const ALL_ITEMS: (NavItem & { permission: Permission | null })[] = [
  { href: '/employees', label: 'Employees', icon: 'users', permission: 'employee:read' },
  { href: '/departments', label: 'Departments', icon: 'building', permission: 'employee:read' },
  { href: '/payroll-inputs', label: 'Payroll inputs', icon: 'calendar', permission: 'payroll-input:read' },
  { href: '/payroll-runs', label: 'Payroll runs', icon: 'banknote', permission: 'payroll-run:read' },
  { href: '/reports', label: 'Reports', icon: 'chart', permission: 'payroll-run:read' },
  { href: '/payslips', label: 'My payslips', icon: 'receipt', permission: 'payslip:read-own' },
  { href: '/notifications', label: 'Notifications', icon: 'bell', permission: null },
  { href: '/users', label: 'Users', icon: 'shield', permission: 'user:read' },
]

// Only what the role may open. (The API enforces this again: hiding a link is a courtesy, not security.)
export function navFor(role: UserRole): NavItem[] {
  return ALL_ITEMS.filter((item) => item.permission === null || can(role, item.permission)).map(({ permission: _permission, ...item }) => item)
}
