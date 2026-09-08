-- Vinden per-skill scoring — each claimed work_skill gets a 0..100 evidence
-- score from the AI sidecar at verify time. All-additive.

-- AlterTable
ALTER TABLE "work_verifications" ADD COLUMN "skill_scores" JSONB;
