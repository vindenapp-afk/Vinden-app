-- CreateEnum
CREATE TYPE "event_category" AS ENUM ('technology', 'business', 'design', 'marketing', 'career', 'education', 'networking', 'other');

-- CreateEnum
CREATE TYPE "event_type" AS ENUM ('mega_event', 'cohort', 'ama', 'workshop', 'career', 'other');

-- CreateEnum
CREATE TYPE "event_price_type" AS ENUM ('free', 'paid');

-- CreateEnum
CREATE TYPE "event_status" AS ENUM ('draft', 'upcoming', 'live', 'past', 'cancelled');

-- CreateEnum
CREATE TYPE "event_attendee_state" AS ENUM ('attending', 'withdrawn');

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "community_id" UUID,
    "company_id" UUID,
    "post_id" UUID,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "poster_media_id" UUID,
    "start_at" TIMESTAMPTZ NOT NULL,
    "end_at" TIMESTAMPTZ NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "venue" VARCHAR(300),
    "meeting_url" VARCHAR(500),
    "language" VARCHAR(40),
    "category" "event_category" NOT NULL,
    "event_type" "event_type" NOT NULL,
    "price_type" "event_price_type" NOT NULL DEFAULT 'free',
    "capacity" INTEGER,
    "attendee_count" INTEGER NOT NULL DEFAULT 0,
    "status" "event_status" NOT NULL DEFAULT 'draft',
    "cancelled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_speakers" (
    "event_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "company" VARCHAR(80),
    "designation" VARCHAR(80),
    "intro" VARCHAR(100),

    CONSTRAINT "event_speakers_pkey" PRIMARY KEY ("event_id","ordinal")
);

-- CreateTable
CREATE TABLE "event_guidelines" (
    "event_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "text" VARCHAR(100) NOT NULL,

    CONSTRAINT "event_guidelines_pkey" PRIMARY KEY ("event_id","ordinal")
);

-- CreateTable
CREATE TABLE "event_tags" (
    "event_id" UUID NOT NULL,
    "tag" VARCHAR(40) NOT NULL,

    CONSTRAINT "event_tags_pkey" PRIMARY KEY ("event_id","tag")
);

-- CreateTable
CREATE TABLE "event_attendees" (
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state" "event_attendee_state" NOT NULL DEFAULT 'attending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "event_attendees_pkey" PRIMARY KEY ("event_id","user_id")
);

-- CreateTable
CREATE TABLE "event_saves" (
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_saves_pkey" PRIMARY KEY ("event_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "events_post_id_key" ON "events"("post_id");

-- CreateIndex
CREATE INDEX "events_status_start_at_idx" ON "events"("status", "start_at");

-- CreateIndex
CREATE INDEX "events_community_id_start_at_idx" ON "events"("community_id", "start_at");

-- CreateIndex
CREATE INDEX "events_creator_id_start_at_idx" ON "events"("creator_id", "start_at" DESC);

-- CreateIndex
CREATE INDEX "event_tags_tag_idx" ON "event_tags"("tag");

-- CreateIndex
CREATE INDEX "event_attendees_user_id_state_idx" ON "event_attendees"("user_id", "state");

-- CreateIndex
CREATE INDEX "event_saves_user_id_idx" ON "event_saves"("user_id");

-- AddForeignKey
ALTER TABLE "event_speakers" ADD CONSTRAINT "event_speakers_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_guidelines" ADD CONSTRAINT "event_guidelines_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_saves" ADD CONSTRAINT "event_saves_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_saves" ADD CONSTRAINT "event_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Raw SQL (Stage 6 plan WS1.3) — validation invariants the schema language
-- can't express (arch §13.6). Defense-in-depth alongside the Zod refines.
-- ============================================================================

ALTER TABLE "events" ADD CONSTRAINT chk_event_time_order  CHECK ("end_at" > "start_at");
ALTER TABLE "events" ADD CONSTRAINT chk_event_capacity    CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "events" ADD CONSTRAINT chk_event_attendee_ct CHECK ("attendee_count" >= 0);
