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