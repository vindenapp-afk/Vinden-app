-- CreateEnum
CREATE TYPE "work_intent_type" AS ENUM ('showcasing', 'collaborators', 'opportunities', 'feedback', 'beta_testers', 'investors', 'hiring');

-- CreateEnum
CREATE TYPE "work_intent_status" AS ENUM ('open', 'filled');

-- CreateEnum
CREATE TYPE "work_view_source" AS ENUM ('feed', 'profile', 'community', 'search', 'direct');

-- CreateEnum
CREATE TYPE "work_link_type" AS ENUM ('github', 'figma', 'youtube');

-- AlterTable
ALTER TABLE "portfolios" ADD COLUMN     "view_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "vouch_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "work_skills" (
    "post_id" UUID NOT NULL,
    "skill" VARCHAR(60) NOT NULL,

    CONSTRAINT "work_skills_pkey" PRIMARY KEY ("post_id","skill")
);

-- CreateTable
CREATE TABLE "work_vouches" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "skill" VARCHAR(60) NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "note" VARCHAR(140),
    "quiet" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_vouches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_intents" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "intent_type" "work_intent_type" NOT NULL,
    "detail" VARCHAR(120),
    "status" "work_intent_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "work_intents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_community_shares" (
    "post_id" UUID NOT NULL,
    "community_id" UUID NOT NULL,
    "shared_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_community_shares_pkey" PRIMARY KEY ("post_id","community_id")
);

-- CreateTable
CREATE TABLE "work_views" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "viewer_id" UUID NOT NULL,
    "is_recruiter" BOOLEAN NOT NULL DEFAULT false,
    "dwell_seconds" INTEGER,
    "source" "work_view_source" NOT NULL,
    "community_id" UUID,
    "viewed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_link_clicks" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "clicker_id" UUID NOT NULL,
    "link_type" "work_link_type" NOT NULL,
    "clicked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_link_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_daily_stats" (
    "post_id" UUID NOT NULL,
    "stat_date" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "unique_views" INTEGER NOT NULL DEFAULT 0,
    "recruiter_views" INTEGER NOT NULL DEFAULT 0,
    "link_clicks" INTEGER NOT NULL DEFAULT 0,
    "vouches_gained" INTEGER NOT NULL DEFAULT 0,
    "comments_gained" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "work_daily_stats_pkey" PRIMARY KEY ("post_id","stat_date")
);

-- CreateIndex
CREATE INDEX "work_skills_skill_idx" ON "work_skills"("skill");

-- CreateIndex
CREATE INDEX "work_vouches_post_id_skill_idx" ON "work_vouches"("post_id", "skill");

-- CreateIndex
CREATE INDEX "work_vouches_voucher_id_created_at_idx" ON "work_vouches"("voucher_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "work_vouches_created_at_idx" ON "work_vouches"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "work_vouches_post_id_voucher_id_skill_key" ON "work_vouches"("post_id", "voucher_id", "skill");

-- CreateIndex
CREATE UNIQUE INDEX "work_intents_post_id_intent_type_key" ON "work_intents"("post_id", "intent_type");

-- CreateIndex
CREATE INDEX "work_community_shares_community_id_created_at_idx" ON "work_community_shares"("community_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "work_views_post_id_viewed_at_idx" ON "work_views"("post_id", "viewed_at" DESC);

-- CreateIndex
CREATE INDEX "work_views_viewed_at_idx" ON "work_views"("viewed_at");

-- CreateIndex
CREATE INDEX "work_link_clicks_post_id_clicked_at_idx" ON "work_link_clicks"("post_id", "clicked_at" DESC);

-- CreateIndex
CREATE INDEX "work_link_clicks_clicked_at_idx" ON "work_link_clicks"("clicked_at");

-- AddForeignKey
ALTER TABLE "work_skills" ADD CONSTRAINT "work_skills_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_vouches" ADD CONSTRAINT "work_vouches_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_vouches" ADD CONSTRAINT "work_vouches_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_intents" ADD CONSTRAINT "work_intents_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_community_shares" ADD CONSTRAINT "work_community_shares_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_community_shares" ADD CONSTRAINT "work_community_shares_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_views" ADD CONSTRAINT "work_views_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_link_clicks" ADD CONSTRAINT "work_link_clicks_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_daily_stats" ADD CONSTRAINT "work_daily_stats_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Stage 9 (WS1.3) — CHECK constraints appended by hand (not expressible in the
-- Prisma schema). Non-negative dwell + non-negative cached vouch weight.
ALTER TABLE "work_views" ADD CONSTRAINT "chk_work_views_dwell_nonneg"
  CHECK ("dwell_seconds" IS NULL OR "dwell_seconds" >= 0);
ALTER TABLE "work_vouches" ADD CONSTRAINT "chk_work_vouches_weight_nonneg"
  CHECK ("weight" >= 0);
