-- This is an empty migration.
-- The rules for the new kind of input and the two new columns. This is its own migration because
-- PostgreSQL will not let a rule use an enum value in the same transaction that adds it.
--   1. deductions AND unpaid leave are never marked taxable (they are not earnings)
--   2. a quantity (hours or days) is more than zero, and only overtime and unpaid leave have one
--   3. unpaid leave always says how many days
--   4. a multiplier only goes with overtime that has hours
ALTER TABLE "payroll_inputs" DROP CONSTRAINT "payroll_inputs_deduction_not_taxable";

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_not_taxable_kinds"
  CHECK ("kind" NOT IN ('DEDUCTION', 'UNPAID_LEAVE') OR "isTaxable" = false);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_quantity_positive"
  CHECK ("quantity" IS NULL OR "quantity" > 0);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_quantity_only_for_hours_and_days"
  CHECK ("quantity" IS NULL OR "kind" IN ('OVERTIME', 'UNPAID_LEAVE'));

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_unpaid_leave_has_days"
  CHECK ("kind" <> 'UNPAID_LEAVE' OR "quantity" IS NOT NULL);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_multiplier_needs_overtime_hours"
  CHECK ("multiplier" IS NULL OR ("kind" = 'OVERTIME' AND "quantity" IS NOT NULL));