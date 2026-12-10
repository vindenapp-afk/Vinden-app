CREATE TABLE "idempotency_records" (
  "id" VARCHAR(64) PRIMARY KEY,
  "fingerprint" VARCHAR(64) NOT NULL,
  "state" VARCHAR(16) NOT NULL DEFAULT 'processing',
  "status_code" INTEGER,
  "body" JSONB,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "idempotency_state_check" CHECK ("state" IN ('processing', 'completed', 'uncertain'))
);
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records" ("expires_at");
