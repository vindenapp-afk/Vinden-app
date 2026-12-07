-- CreateTable
CREATE TABLE "application_evidence" (
    "application_id" UUID NOT NULL,
    "schema_version" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "payload_sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_evidence_pkey" PRIMARY KEY ("application_id")
);

-- CreateTable
CREATE TABLE "evidence_access_log" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "viewer_id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "viewed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evidence_access_log_application_id_viewed_at_idx" ON "evidence_access_log"("application_id", "viewed_at");

-- AddForeignKey
ALTER TABLE "application_evidence" ADD CONSTRAINT "application_evidence_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_access_log" ADD CONSTRAINT "evidence_access_log_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "application_evidence"("application_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Evidence snapshots are immutable: the company reads them, nobody edits them.
CREATE FUNCTION application_evidence_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'application_evidence is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_evidence_no_update
  BEFORE UPDATE ON "application_evidence"
  FOR EACH ROW EXECUTE FUNCTION application_evidence_immutable();
