-- Stage 8: Company & Recruiter Panel
-- Hand-reviewed per WS0.2: the auto-generated DROPs of the FTS objects
-- (search_documents.tsv generated column, search_documents_tsv_idx,
-- post_tags_tag_trgm_idx) and a spurious communities.updated_at DROP DEFAULT
-- were removed. Additive enum values ('paused'/'job'/'company') are NOT
-- referenced by any statement in this migration (the seed inserts them later),
-- so PG 16's same-transaction ADD VALUE restriction is satisfied.

-- CreateEnum
CREATE TYPE "company_size" AS ENUM ('only_me', 's1_5', 's5_10', 's10_20', 's20_50', 's50_plus');

-- CreateEnum
CREATE TYPE "company_type" AS ENUM ('startup', 'smb', 'enterprise', 'education', 'non_profit');

-- CreateEnum
CREATE TYPE "investment_stage" AS ENUM ('seed', 'series_a', 'series_b', 'growth', 'ipo', 'acquired');

-- CreateEnum
CREATE TYPE "social_platform" AS ENUM ('linkedin', 'x', 'instagram', 'github');

-- CreateEnum
CREATE TYPE "company_member_role" AS ENUM ('admin', 'moderator', 'member');

-- CreateEnum
CREATE TYPE "interview_mode" AS ENUM ('online', 'in_person');

-- CreateEnum
CREATE TYPE "interview_status" AS ENUM ('scheduled', 'completed', 'cancelled');

-- AlterEnum
ALTER TYPE "job_status" ADD VALUE 'paused';

-- AlterEnum
ALTER TYPE "post_type" ADD VALUE 'job';

-- AlterEnum
ALTER TYPE "report_entity_type" ADD VALUE 'company';

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "banner_media_id" UUID,
ADD COLUMN     "company_type" "company_type",
ADD COLUMN     "description" VARCHAR(100),
ADD COLUMN     "follower_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "investment_stage" "investment_stage",
ADD COLUMN     "is_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "size" "company_size",
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "website_url" VARCHAR(100);

-- AlterTable
ALTER TABLE "job_applications" ADD COLUMN     "experience_level_score" INTEGER,
ADD COLUMN     "profile_completeness_score" INTEGER;

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "company_id" UUID,
ADD COLUMN     "job_id" UUID;

-- CreateTable
CREATE TABLE "company_locations" (
    "company_id" UUID NOT NULL,
    "location" VARCHAR(120) NOT NULL,

    CONSTRAINT "company_locations_pkey" PRIMARY KEY ("company_id","location")
);

-- CreateTable
CREATE TABLE "company_social_links" (
    "company_id" UUID NOT NULL,
    "platform" "social_platform" NOT NULL,
    "url" VARCHAR(300) NOT NULL,

    CONSTRAINT "company_social_links_pkey" PRIMARY KEY ("company_id","platform")
);

-- CreateTable
CREATE TABLE "company_benefits" (
    "company_id" UUID NOT NULL,
    "benefit" VARCHAR(80) NOT NULL,

    CONSTRAINT "company_benefits_pkey" PRIMARY KEY ("company_id","benefit")
);

-- CreateTable
CREATE TABLE "company_culture_media" (
    "company_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_culture_media_pkey" PRIMARY KEY ("company_id","ordinal")
);

-- CreateTable
CREATE TABLE "company_members" (
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "company_member_role" NOT NULL DEFAULT 'member',
    "title" VARCHAR(80),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_members_pkey" PRIMARY KEY ("company_id","user_id")
);

-- CreateTable
CREATE TABLE "company_follows" (
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_follows_pkey" PRIMARY KEY ("company_id","user_id")
);

-- CreateTable
CREATE TABLE "interviews" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "scheduled_at" TIMESTAMPTZ NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "mode" "interview_mode" NOT NULL DEFAULT 'online',
    "location_or_link" VARCHAR(500),
    "assigned_to" UUID,
    "status" "interview_status" NOT NULL DEFAULT 'scheduled',
    "notes" VARCHAR(1000),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_culture_media_company_id_media_id_key" ON "company_culture_media"("company_id", "media_id");

-- CreateIndex
CREATE INDEX "company_members_user_id_idx" ON "company_members"("user_id");

-- CreateIndex
CREATE INDEX "company_follows_user_id_idx" ON "company_follows"("user_id");

-- CreateIndex
CREATE INDEX "interviews_application_id_idx" ON "interviews"("application_id");

-- CreateIndex
CREATE INDEX "interviews_status_scheduled_at_idx" ON "interviews"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "events_company_id_start_at_idx" ON "events"("company_id", "start_at");

-- CreateIndex
CREATE INDEX "posts_company_id_created_at_idx" ON "posts"("company_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_locations" ADD CONSTRAINT "company_locations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_social_links" ADD CONSTRAINT "company_social_links_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_benefits" ADD CONSTRAINT "company_benefits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_culture_media" ADD CONSTRAINT "company_culture_media_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_members" ADD CONSTRAINT "company_members_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_members" ADD CONSTRAINT "company_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_follows" ADD CONSTRAINT "company_follows_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_follows" ADD CONSTRAINT "company_follows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ==== Appended raw SQL (WS1.3) — not expressible in schema.prisma ====

-- README: "Duplicate company name -> prevent creation" (soft-deleted names are reusable)
CREATE UNIQUE INDEX "companies_name_live_uniq"
  ON "companies" (lower("name")) WHERE "deleted_at" IS NULL;

-- New ATS breakdown columns share the 0-100 contract (arch §14.3 pattern)
ALTER TABLE "job_applications" ADD CONSTRAINT "chk_application_scores_v1"
  CHECK (("experience_level_score" IS NULL OR "experience_level_score" BETWEEN 0 AND 100)
     AND ("profile_completeness_score" IS NULL OR "profile_completeness_score" BETWEEN 0 AND 100));

ALTER TABLE "interviews" ADD CONSTRAINT "chk_interview_duration"
  CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 480);

ALTER TABLE "companies" ADD CONSTRAINT "chk_company_follower_count"
  CHECK ("follower_count" >= 0);
