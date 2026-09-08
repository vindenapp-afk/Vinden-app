-- Vinden V1 — proof-of-work verification (all-additive, WS2).
-- One report per work, upserted on re-verify (candidate_resumes precedent).

-- CreateEnum
CREATE TYPE "work_verification_status" AS ENUM ('processing', 'completed', 'failed', 'unverifiable');

-- CreateEnum
CREATE TYPE "work_verification_source_type" AS ENUM ('github', 'pdf');

-- CreateTable
CREATE TABLE "work_verifications" (
    "post_id" UUID NOT NULL,
    "status" "work_verification_status" NOT NULL,
    "source_type" "work_verification_source_type",
    "source_ref" TEXT,
    "confidence" INTEGER,
    "work_score" INTEGER,
    "score_components" JSONB,
    "strong_signals" JSONB,
    "weak_signals" JSONB,
    "concerns" JSONB,
    "detected_skills" TEXT[],
    "step_outputs" JSONB,
    "report_version" TEXT NOT NULL DEFAULT 'v1',
    "failure_reason" TEXT,
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "work_verifications_pkey" PRIMARY KEY ("post_id")
);

-- CreateIndex
CREATE INDEX "work_verifications_status_idx" ON "work_verifications"("status");

-- AddForeignKey
ALTER TABLE "work_verifications" ADD CONSTRAINT "work_verifications_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
