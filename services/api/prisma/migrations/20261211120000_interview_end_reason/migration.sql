-- Owner decision #6 (A): record why an AI interview ended.
ALTER TABLE "ai_interview_sessions" ADD COLUMN "end_reason" VARCHAR(20);
