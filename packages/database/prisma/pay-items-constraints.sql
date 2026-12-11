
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