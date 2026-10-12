CREATE TABLE "event_consumer_receipts" (
  "consumer" VARCHAR(100) NOT NULL,
  "event_id" VARCHAR(300) NOT NULL,
  "completed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "event_consumer_receipts_pkey" PRIMARY KEY ("consumer", "event_id")
);
