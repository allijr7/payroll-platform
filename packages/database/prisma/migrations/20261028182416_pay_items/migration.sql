-- CreateEnum
CREATE TYPE "PayItemKind" AS ENUM ('BASIC_SALARY', 'ALLOWANCE', 'DEDUCTION');

-- CreateTable
CREATE TABLE "pay_items" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" "PayItemKind" NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "isTaxable" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pay_items_employeeId_effectiveFrom_idx" ON "pay_items"("employeeId", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database itself enforces for pay items, whatever the app does:
--   1. an amount is always more than zero
--   2. an item never ends before it starts
--   3. basic salary always carries the one reserved name
--   4. an employee never has the same item twice at the same time (names compared ignoring letter
--      case; an open end date counts as "forever"). That also means only one basic salary at a time.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_end_after_start"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_basic_salary_name"
  CHECK ("kind" <> 'BASIC_SALARY' OR "name" = 'Basic salary');

ALTER TABLE "pay_items" ADD CONSTRAINT "pay_items_no_overlap"
  EXCLUDE USING gist ("employeeId" WITH =, lower("name") WITH =, daterange("effectiveFrom", "effectiveTo", '[]') WITH &&);