-- Rules for the notifications about a payroll run (submitted, approved, sent back).
-- This goes in the SAME migration as the new enum values, so it must not use them: only text comparisons below.

-- Before, any one kind could be sent only once per person per run. That is still right for "payslip ready", but a
-- run can be submitted again after it is sent back, and the approvers must be told each time. So the rule now covers
-- "payslip ready" only. (skipDuplicates in the app relies on this index to make a retry harmless.)
CREATE UNIQUE INDEX notifications_payslip_ready_once
  ON "notifications" ("userId", "runId")
  WHERE kind = 'PAYSLIP_READY';

-- A notification about a payroll run must say which run.
ALTER TABLE "notifications"
  ADD CONSTRAINT notifications_run_events_have_a_run
  CHECK (kind::text NOT IN ('RUN_SUBMITTED', 'RUN_APPROVED', 'RUN_SENT_BACK') OR "runId" IS NOT NULL);