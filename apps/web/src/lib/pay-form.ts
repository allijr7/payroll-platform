export const CREATE_PAY_FIELDS = ['kind', 'name', 'amount', 'effectiveFrom', 'effectiveTo'] as const
export const REVISE_PAY_FIELDS = ['amount', 'effectiveFrom'] as const

// Exactly what was typed, so the form can be shown again after a mistake
export function readPayValues(formData: FormData, fields: readonly string[]): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? '')]))
}

// A blank box means "not given", so it is left out and the shared rules say what is missing
function withoutBlanks(values: Record<string, string>, fields: readonly string[]): Record<string, string> {
  const input: Record<string, string> = {}
  for (const field of fields) {
    const value = values[field]?.trim()
    if (value) input[field] = value
  }
  return input
}

export function toCreatePayInput(values: Record<string, string>, isTaxable: boolean) {
  return { ...withoutBlanks(values, CREATE_PAY_FIELDS), isTaxable }
}

export const toRevisePayInput = (values: Record<string, string>) => withoutBlanks(values, REVISE_PAY_FIELDS)

// Ending: a blank box means "remove the end date" (null)
export const toEndPayInput = (values: Record<string, string>) => ({ effectiveTo: values.effectiveTo?.trim() || null })