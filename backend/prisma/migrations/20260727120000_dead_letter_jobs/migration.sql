-- Stage 10 (WS1.2): Dead-letter store for exhausted BullMQ jobs.
CREATE TABLE "dead_letter_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "queue" VARCHAR(100) NOT NULL,
    "job_name" VARCHAR(200) NOT NULL,
    "job_id" VARCHAR(300),
    "payload" JSONB NOT NULL,
    "error" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "failed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "replayed_at" TIMESTAMPTZ,

    CONSTRAINT "dead_letter_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dead_letter_jobs_queue_idx" ON "dead_letter_jobs"("queue");
CREATE INDEX "dead_letter_jobs_failed_at_idx" ON "dead_letter_jobs"("failed_at");
