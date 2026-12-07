-- CreateEnum
CREATE TYPE "ai_interview_status" AS ENUM ('in_progress', 'completed', 'budget_exhausted', 'abandoned');

-- CreateEnum
CREATE TYPE "ai_interview_turn_status" AS ENUM ('asked', 'answered', 'evaluated');

-- CreateEnum
CREATE TYPE "ai_provider_call_kind" AS ENUM ('stt', 'llm', 'tts');

-- CreateEnum
CREATE TYPE "ai_provider_call_status" AS ENUM ('reserved', 'settled', 'failed');

-- CreateTable
CREATE TABLE "ai_interview_sessions" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_family" VARCHAR(20) NOT NULL,
    "status" "ai_interview_status" NOT NULL DEFAULT 'in_progress',
    "budget_paise" INTEGER NOT NULL,
    "spent_paise" INTEGER NOT NULL DEFAULT 0,
    "reserved_paise" INTEGER NOT NULL DEFAULT 0,
    "max_questions" INTEGER NOT NULL,
    "max_duration_sec" INTEGER NOT NULL,
    "consent_policy_version" VARCHAR(40),
    "consented_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "ai_interview_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_interview_turns" (
    "session_id" UUID NOT NULL,
    "idx" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "focus" VARCHAR(30) NOT NULL,
    "answer" TEXT,
    "status" "ai_interview_turn_status" NOT NULL DEFAULT 'asked',
    "evaluation" JSONB,
    "asked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ,
    "evaluated_at" TIMESTAMPTZ,

    CONSTRAINT "ai_interview_turns_pkey" PRIMARY KEY ("session_id","idx")
);

-- CreateTable
CREATE TABLE "ai_provider_calls" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "turn_idx" INTEGER NOT NULL,
    "kind" "ai_provider_call_kind" NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "attempt" INTEGER NOT NULL,
    "units" DOUBLE PRECISION,
    "estimated_paise" INTEGER NOT NULL,
    "actual_paise" INTEGER,
    "status" "ai_provider_call_status" NOT NULL DEFAULT 'reserved',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settled_at" TIMESTAMPTZ,

    CONSTRAINT "ai_provider_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_interview_sessions_post_id_key" ON "ai_interview_sessions"("post_id");

-- CreateIndex
CREATE INDEX "ai_interview_sessions_user_id_idx" ON "ai_interview_sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_provider_calls_session_id_turn_idx_kind_attempt_key" ON "ai_provider_calls"("session_id", "turn_idx", "kind", "attempt");

-- AddForeignKey
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_turns" ADD CONSTRAINT "ai_interview_turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ai_interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_provider_calls" ADD CONSTRAINT "ai_provider_calls_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ai_interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

