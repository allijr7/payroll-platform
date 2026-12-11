// The text fields of the employee form, in the order they are shown
export const EMPLOYEE_FIELDS = [
  'employeeNumber',
  'firstName',
  'lastName',
  'nationalId',
  'kraPin',
  'nssfNumber',
  'shaNumber',
  'dateOfBirth',
  'email',
  'phone',
  'departmentId',
  'jobTitle',
  'hireDate',
] as const

export type EmployeeField = (typeof EMPLOYEE_FIELDS)[number]

// Exactly what the user typed, so the form can be shown again after a mistake
export function readValues(formData: FormData): Record<EmployeeField, string> {
  return Object.fromEntries(EMPLOYEE_FIELDS.map((field) => [field, String(formData.get(field) ?? '')])) as Record<EmployeeField, string>
}

// Browsers send empty text boxes as "". The API treats a missing field as "not given",
// so blanks are left out and the rest is trimmed.
export function toEmployeeInput(values: Record<string, string>): Record<string, string> {
  const input: Record<string, string> = {}
  for (const field of EMPLOYEE_FIELDS) {
    const value = values[field]?.trim()
    if (value) input[field] = value
  }
  return input
}

// Fields that must always have a value. Anything else may be left empty.
export const REQUIRED_LABELS: Partial<Record<EmployeeField, string>> = {
  employeeNumber: 'Employee number',
  firstName: 'First name',
  lastName: 'Last name',
  nationalId: 'ID number',
  kraPin: 'KRA PIN',
  jobTitle: 'Job title',
  hireDate: 'Hire date',
}

const isRequired = (field: string): field is keyof typeof REQUIRED_LABELS => field in REQUIRED_LABELS

// For editing: an emptied optional box means "clear it" (null); required boxes stay as typed
// so that an empty one is reported instead of silently ignored.
export function toUpdateInput(values: Record<string, string>): Record<string, string | null> {
  const input: Record<string, string | null> = {}
  for (const field of EMPLOYEE_FIELDS) {
    const value = (values[field] ?? '').trim()
    input[field] = isRequired(field) ? value : value === '' ? null : value
  }
  return input
}

// An empty required box should always say "<Label> is required", whatever format rule it would also break
export function withRequiredMessages(values: Record<string, string>, errors: Record<string, string>): Record<string, string> {
  const result = { ...errors }
  for (const [field, label] of Object.entries(REQUIRED_LABELS)) {
    if ((values[field] ?? '').trim() === '') result[field] = `${label} is required`
  }
  return result
}
