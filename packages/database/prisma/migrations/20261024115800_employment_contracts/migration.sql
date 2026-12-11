-- CreateEnum
CREATE TYPE "ContractType" AS ENUM ('PERMANENT', 'FIXED_TERM', 'CASUAL', 'INTERN');

-- CreateTable
CREATE TABLE "employment_contracts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "contractType" "ContractType" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employment_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employment_contracts_employeeId_startDate_idx" ON "employment_contracts"("employeeId", "startDate");

-- AddForeignKey
ALTER TABLE "employment_contracts" ADD CONSTRAINT "employment_contracts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_contracts" ADD CONSTRAINT "employment_contracts_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database itself enforces for employment contracts, whatever the app does:
--   1. an employee's contracts never overlap in time (an open end date counts as "forever")
--   2. a contract never ends before it starts
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "employment_contracts"
  ADD CONSTRAINT "employment_contracts_end_after_start"
  CHECK ("endDate" IS NULL OR "endDate" >= "startDate");

ALTER TABLE "employment_contracts"
  ADD CONSTRAINT "employment_contracts_no_overlap"
  EXCLUDE USING gist ("employeeId" WITH =, daterange("startDate", "endDate", '[]') WITH &&);