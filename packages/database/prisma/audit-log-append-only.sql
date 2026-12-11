
-- Make audit_logs append-only: the database itself refuses UPDATE, DELETE and TRUNCATE,
-- so not even a bug in the API (or someone with a SQL console) can quietly rewrite history.
CREATE FUNCTION audit_logs_reject_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% not allowed)', TG_OP;
END;
$$;

CREATE TRIGGER audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION audit_logs_reject_changes();

CREATE TRIGGER audit_logs_no_truncate
BEFORE TRUNCATE ON "audit_logs"
FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_reject_changes();
