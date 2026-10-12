CREATE TABLE "domain_event_outbox" (
  "id" UUID PRIMARY KEY,
  "event" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "delivered_at" TIMESTAMPTZ
);
CREATE INDEX "domain_event_outbox_delivered_at_created_at_idx" ON "domain_event_outbox" ("delivered_at", "created_at");
