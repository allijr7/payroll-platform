
-- Rules the database itself enforces for payroll inputs, whatever the app does:
--   1. an amount is always more than zero
--   2. the month is stored as its first day (so "October 2026" is always 2026-10-01)
--   3. a deduction is never marked taxable (tax is worked out on earnings only)
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_period_is_first_of_month"
  CHECK (EXTRACT(DAY FROM "period") = 1);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_deduction_not_taxable"
  CHECK ("kind" <> 'DEDUCTION' OR "isTaxable" = false);