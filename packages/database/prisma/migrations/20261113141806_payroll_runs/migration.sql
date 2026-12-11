-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED', 'CANCELLED');

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "period" DATE NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "preparedById" UUID NOT NULL,
    "calculatedAt" TIMESTAMP(3),
    "submittedById" UUID,
    "submittedAt" TIMESTAMP(3),
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "finalizedById" UUID,
    "finalizedAt" TIMESTAMP(3),
    "cancelledById" UUID,
    "cancelledAt" TIMESTAMP(3),
    "reason" TEXT,
    "employeeCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "warningCount" INTEGER NOT NULL DEFAULT 0,
    "totalGross" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalNet" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalPaye" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalEmployerCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_lines" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "grossPay" DECIMAL(12,2) NOT NULL,
    "netPay" DECIMAL(12,2) NOT NULL,
    "paye" DECIMAL(12,2) NOT NULL,
    "employerCost" DECIMAL(12,2) NOT NULL,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "warningCount" INTEGER NOT NULL DEFAULT 0,
    "calculation" JSONB NOT NULL,

    CONSTRAINT "payroll_run_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payroll_runs_organizationId_period_idx" ON "payroll_runs"("organizationId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_lines_runId_employeeId_key" ON "payroll_run_lines"("runId", "employeeId");

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_lines" ADD CONSTRAINT "payroll_run_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database itself enforces for payroll runs, whatever the app does.
--
-- 1. The month is stored as its first day.
-- 2. Only ONE live (not cancelled) run can exist for an organization and month. That is the lock on the period.
-- 3. Separation of duties: nobody who prepared or submitted a run can approve or finalize it.
-- 4. Each step needs its facts: a calculated run has a calculation time, an approved run has an approver, and so on.
-- 5. A run with errors can never be submitted, approved or finalized.
-- 6. The steps happen in order (a trigger below), and a finalized run can never be changed or deleted.
-- 7. The employee lines of a run can only change while it is a draft or calculated: once submitted, they are frozen.

ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_period_is_first_of_month"
  CHECK (EXTRACT(DAY FROM "period") = 1);

CREATE UNIQUE INDEX "payroll_runs_one_live_run_per_period"
  ON "payroll_runs" ("organizationId", "period") WHERE "status" <> 'CANCELLED';

ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approver_not_preparer"
  CHECK ("approvedById" IS NULL OR ("approvedById" <> "preparedById" AND "approvedById" IS DISTINCT FROM "submittedById"));

ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_finalizer_not_preparer"
  CHECK ("finalizedById" IS NULL OR ("finalizedById" <> "preparedById" AND "finalizedById" IS DISTINCT FROM "submittedById"));

ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_stage_facts" CHECK (
  ("status" NOT IN ('CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED') OR "calculatedAt" IS NOT NULL)
  AND ("status" NOT IN ('PENDING_APPROVAL', 'APPROVED', 'FINALIZED') OR ("submittedById" IS NOT NULL AND "submittedAt" IS NOT NULL))
  AND ("status" NOT IN ('APPROVED', 'FINALIZED') OR ("approvedById" IS NOT NULL AND "approvedAt" IS NOT NULL))
  AND ("status" <> 'FINALIZED' OR ("finalizedById" IS NOT NULL AND "finalizedAt" IS NOT NULL))
  AND ("status" <> 'CANCELLED' OR ("cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL AND "reason" IS NOT NULL))
);

ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_no_errors_past_review"
  CHECK ("errorCount" = 0 OR "status" IN ('DRAFT', 'CALCULATED', 'CANCELLED'));

CREATE FUNCTION payroll_runs_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'payroll_run_not_deletable: only a draft payroll run can be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'FINALIZED' THEN
    RAISE EXCEPTION 'payroll_run_finalized: a finalized payroll run cannot be changed';
  END IF;

  IF NEW."status" <> OLD."status" AND NOT (
       (OLD."status" = 'DRAFT'            AND NEW."status" IN ('CALCULATED', 'CANCELLED'))
    OR (OLD."status" = 'CALCULATED'       AND NEW."status" IN ('PENDING_APPROVAL', 'CANCELLED'))
    OR (OLD."status" = 'PENDING_APPROVAL' AND NEW."status" IN ('APPROVED', 'DRAFT', 'CANCELLED'))
    OR (OLD."status" = 'APPROVED'         AND NEW."status" IN ('FINALIZED', 'CANCELLED'))
  ) THEN
    RAISE EXCEPTION 'payroll_run_bad_step: a % payroll run cannot become %', OLD."status", NEW."status";
  END IF;

  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payroll_runs_guard" BEFORE UPDATE OR DELETE ON "payroll_runs"
  FOR EACH ROW EXECUTE FUNCTION payroll_runs_guard();

CREATE FUNCTION payroll_run_lines_guard() RETURNS trigger AS $$
DECLARE
  run_status "PayrollRunStatus";
BEGIN
  SELECT "status" INTO run_status FROM "payroll_runs" WHERE "id" = COALESCE(NEW."runId", OLD."runId");
  IF run_status IS NOT NULL AND run_status NOT IN ('DRAFT', 'CALCULATED') THEN
    RAISE EXCEPTION 'payroll_run_locked: the lines of a % payroll run cannot be changed', run_status;
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payroll_run_lines_guard" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_lines"
  FOR EACH ROW EXECUTE FUNCTION payroll_run_lines_guard();