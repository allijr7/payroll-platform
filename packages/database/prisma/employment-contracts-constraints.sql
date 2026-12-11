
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