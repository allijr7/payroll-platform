export const CREATE_INPUT_FIELDS = ['employeeId', 'period', 'kind', 'description', 'amount', 'quantity', 'overtimeRate'] as const

// Exactly what was typed, so the form can be shown again after a mistake
export function readInputValues(formData: FormData, fields: readonly string[]): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? '')]))
}

// A blank box means "not given", so it is left out and the shared rules say what is missing
export function toCreateInputBody(values: Record<string, string>, isTaxable: boolean) {
  const body: Record<string, string | boolean> = {}
  for (const field of CREATE_INPUT_FIELDS) {
    const value = values[field]?.trim()
    if (value) body[field] = value
  }
  return { ...body, isTaxable }
}

// Editing: a blank amount means "leave it", a blank description means "remove it". The taxable box is
// only sent when it was actually on the screen (deductions and unpaid leave have none).
export function toUpdateInputBody(values: { amount: string; description: string }, taxable: { shown: boolean; checked: boolean }) {
  return {
    ...(values.amount.trim() && { amount: values.amount.trim() }),
    description: values.description.trim() || null,
    ...(taxable.shown && { isTaxable: taxable.checked }),
  }
}