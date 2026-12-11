-- Owner decision #10, option A (D16): evidence snapshots and the company access
-- log cannot be removed by accident.

-- The access log points at the application, not the snapshot, so it outlives a
-- purged snapshot. RESTRICT: a hard delete of an application with a log fails.
ALTER TABLE "evidence_access_log" DROP CONSTRAINT "evidence_access_log_application_id_fkey";
ALTER TABLE "evidence_access_log" ADD CONSTRAINT "evidence_access_log_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A snapshot is no longer removed silently by a cascade from its application.
ALTER TABLE "application_evidence" DROP CONSTRAINT "application_evidence_application_id_fkey";
ALTER TABLE "application_evidence" ADD CONSTRAINT "application_evidence_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The access log is append-only.
CREATE FUNCTION evidence_access_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'evidence_access_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER evidence_access_log_no_change
  BEFORE UPDATE OR DELETE ON "evidence_access_log"
  FOR EACH ROW EXECUTE FUNCTION evidence_access_log_append_only();

-- A snapshot is deleted only by the account purge, which sets the
-- transaction-local flag app.evidence_purge = 'on' first.
CREATE FUNCTION application_evidence_guard_delete() RETURNS trigger AS $$
BEGIN
  IF current_setting('app.evidence_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'application_evidence is deleted only by the account purge';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_evidence_no_delete
  BEFORE DELETE ON "application_evidence"
  FOR EACH ROW EXECUTE FUNCTION application_evidence_guard_delete();
