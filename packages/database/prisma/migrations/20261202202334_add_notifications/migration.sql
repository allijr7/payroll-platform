-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('PAYSLIP_READY');

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "runId" UUID,
    "employeeId" UUID,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_idx" ON "notifications"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_kind_runId_key" ON "notifications"("userId", "kind", "runId");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Rules for notifications, kept in the database so they hold however a notification is created or changed.

-- A "payslip ready" notification is about one payslip, so it must say which run and which employee.
ALTER TABLE "notifications"
  ADD CONSTRAINT notifications_payslip_ready_has_run_and_employee
  CHECK (kind <> 'PAYSLIP_READY' OR ("runId" IS NOT NULL AND "employeeId" IS NOT NULL));

-- A notification can only be marked read, and only once. Nothing else about it can change, and a read one
-- cannot be made unread again. (The read time is the only thing that is ever updated.)
CREATE FUNCTION notifications_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."organizationId" IS DISTINCT FROM OLD."organizationId"
     OR NEW."userId" IS DISTINCT FROM OLD."userId"
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW."runId" IS DISTINCT FROM OLD."runId"
     OR NEW."employeeId" IS DISTINCT FROM OLD."employeeId"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'notification_immutable: only the read time of a notification can change'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'notification_immutable';
  END IF;
  IF OLD."readAt" IS NOT NULL AND NEW."readAt" IS DISTINCT FROM OLD."readAt" THEN
    RAISE EXCEPTION 'notification_read_once: a notification that has been read cannot be changed'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'notification_read_once';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER notifications_guard BEFORE UPDATE ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION notifications_guard();