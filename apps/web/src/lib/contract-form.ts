export const CONTRACT_FIELDS = ['contractType', 'startDate', 'endDate', 'notes'] as const
export type ContractField = (typeof CONTRACT_FIELDS)[number]

// Exactly what was typed, so the form can be shown again after a mistake
export function readContractValues(formData: FormData): Record<ContractField, string> {
  return Object.fromEntries(CONTRACT_FIELDS.map((field) => [field, String(formData.get(field) ?? '')])) as Record<ContractField, string>
}

// Adding: a blank box means "not given", so it is left out
export function toCreateContractInput(values: Record<string, string>): Record<string, string> {
  const input: Record<string, string> = {}
  for (const field of CONTRACT_FIELDS) {
    const value = values[field]?.trim()
    if (value) input[field] = value
  }
  return input
}

// Editing: a blank box means "clear it" (null). Only these two can ever change.
export function toUpdateContractInput(values: Record<string, string>): { endDate: string | null; notes: string | null } {
  return { endDate: values.endDate?.trim() || null, notes: values.notes?.trim() || null }
}