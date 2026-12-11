-- CreateEnum
CREATE TYPE "PayrollInputKind" AS ENUM ('OVERTIME', 'BONUS', 'COMMISSION', 'EXTRA_EARNING', 'DEDUCTION');

-- CreateTable
CREATE TABLE "payroll_inputs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "period" DATE NOT NULL,
    "kind" "PayrollInputKind" NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "isTaxable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_inputs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payroll_inputs_organizationId_period_idx" ON "payroll_inputs"("organizationId", "period");

-- CreateIndex
CREATE INDEX "payroll_inputs_employeeId_period_idx" ON "payroll_inputs"("employeeId", "period");

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database itself enforces for payroll inputs, whatever the app does:
--   1. an amount is always more than zero
--   2. the month is stored as its first day (so "October 2026" is always 2026-10-01)
--   3. a deduction is never marked taxable (tax is worked out on earnings only)
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_period_is_first_of_month"
  CHECK (EXTRACT(DAY FROM "period") = 1);

ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_deduction_not_taxable"
  CHECK ("kind" <> 'DEDUCTION' OR "isTaxable" = false);