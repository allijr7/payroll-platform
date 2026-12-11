import type { EmployeeDto } from '@payroll/contracts'
import { formatDate, STATUS_LABELS } from './format'

export interface DetailRow {
  label: string
  value: string
  muted?: boolean // greyed out: not set, or hidden from this role
}

export interface DetailSection {
  title: string
  rows: DetailRow[]
}

export const RESTRICTED = 'Restricted for your role'

// Decides what to show for every field, in one place that can be tested without rendering anything.
export function buildSections(employee: EmployeeDto): DetailSection[] {
  const open = (label: string, value: string | null): DetailRow => (value ? { label, value } : { label, value: '—', muted: true })

  // Sensitive details: a role without access sees "Restricted", never an empty-looking value
  const sensitive = (label: string, value: string | null): DetailRow =>
    employee.sensitiveVisible ? open(label, value) : { label, value: RESTRICTED, muted: true }

  return [
    {
      title: 'Identity',
      rows: [
        open('Employee number', employee.employeeNumber),
        open('Full name', `${employee.firstName} ${employee.lastName}`),
        sensitive('ID number', employee.nationalId),
        sensitive('Date of birth', employee.dateOfBirth ? formatDate(employee.dateOfBirth) : null),
      ],
    },
    {
      title: 'Statutory numbers',
      rows: [
        sensitive('KRA PIN', employee.kraPin),
        sensitive('NSSF number', employee.nssfNumber),
        sensitive('SHA number', employee.shaNumber),
      ],
    },
    {
      title: 'Contact',
      rows: [open('Email', employee.email), open('Phone', employee.phone)],
    },
    {
      title: 'Employment',
      rows: [
        open('Job title', employee.jobTitle),
        open('Department', employee.departmentName),
        open('Status', STATUS_LABELS[employee.status]),
        open('Hire date', formatDate(employee.hireDate)),
        ...(employee.terminationDate ? [open('Termination date', formatDate(employee.terminationDate))] : []),
      ],
    },
    {
      title: 'Login account',
      rows: [employee.login ? open('Signs in as', employee.login.email) : { label: 'Signs in as', value: 'No login linked', muted: true }],
    },
  ]
}
