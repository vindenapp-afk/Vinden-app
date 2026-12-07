-- Stage 5: Communities (full module)
-- Hand-edited from `prisma migrate diff` per implementation_plan_stage5.md WS1:
--   1. The auto-generated DROPs of the Stage-3 FTS objects (search_documents.tsv,
--      its GIN index, post_tags_tag_trgm_idx) were REMOVED — those are raw-SQL
--      objects invisible to schema.prisma; dropping them would silently break /search.
--      (Same lesson as the Stage-4 migration; guarded by migration.test.ts.)
--   2. `communities.updated_at` is added WITH a DEFAULT so the 10 seeded rows backfill.
--   3. `communities.visibility` is converted in place (USING cast) instead of
--      drop+recreate, so existing rows are preserved (all are 'public').

-- CreateEnum
CREATE TYPE "community_visibility" AS ENUM ('public', 'private');

-- CreateEnum
CREATE TYPE "community_posting_access" AS ENUM ('everyone', 'approved', 'admins');

-- CreateEnum
CREATE TYPE "community_feature_access" AS ENUM ('everyone', 'admins');

-- CreateEnum
CREATE TYPE "community_invite_status" AS ENUM ('pending', 'accepted', 'declined');

-- CreateEnum
CREATE TYPE "community_join_request_status" AS ENUM ('pending', 'approved', 'declined');

-- AlterEnum
ALTER TYPE "media_kind" ADD VALUE 'community_icon';
ALTER TYPE "media_kind" ADD VALUE 'community_cover';

-- AlterTable: new communities columns (updated_at gets a default to backfill existing rows)
ALTER TABLE "communities" ADD COLUMN     "category" VARCHAR(60),
ADD COLUMN     "cover_media_id" UUID,
ADD COLUMN     "discussion_access" "community_feature_access" NOT NULL DEFAULT 'everyone',
ADD COLUMN     "discussions_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "event_access" "community_feature_access" NOT NULL DEFAULT 'everyone',
ADD COLUMN     "events_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "posting_access" "community_posting_access" NOT NULL DEFAULT 'everyone',
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable: convert communities.visibility (text 'public') to the enum in place
ALTER TABLE "communities" ALTER COLUMN "visibility" DROP DEFAULT;
ALTER TABLE "communities" ALTER COLUMN "visibility" TYPE "community_visibility" USING "visibility"::"community_visibility";
ALTER TABLE "communities" ALTER COLUMN "visibility" SET DEFAULT 'public';

-- AlterTable
ALTER TABLE "community_members" ADD COLUMN     "is_approved_poster" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "reports" ADD COLUMN     "community_id" UUID;

-- CreateTable
CREATE TABLE "community_tags" (
    "community_id" UUID NOT NULL,
    "tag" VARCHAR(40) NOT NULL,

    CONSTRAINT "community_tags_pkey" PRIMARY KEY ("community_id","tag")
);

-- CreateTable
CREATE TABLE "community_guidelines" (
    "community_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "text" VARCHAR(300) NOT NULL,

    CONSTRAINT "community_guidelines_pkey" PRIMARY KEY ("community_id","ordinal")
);

-- CreateTable
CREATE TABLE "community_invites" (
    "id" UUID NOT NULL,
    "community_id" UUID NOT NULL,
    "inviter_id" UUID NOT NULL,
    "invitee_id" UUID NOT NULL,
    "status" "community_invite_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ,

    CONSTRAINT "community_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_join_requests" (
    "id" UUID NOT NULL,
    "community_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "community_join_request_status" NOT NULL DEFAULT 'pending',
    "decided_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ,

    CONSTRAINT "community_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_analytics_daily" (
    "community_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "members_joined" INTEGER NOT NULL DEFAULT 0,
    "members_left" INTEGER NOT NULL DEFAULT 0,
    "posts_created" INTEGER NOT NULL DEFAULT 0,
    "reactions" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "events_created" INTEGER NOT NULL DEFAULT 0,
    "rsvps" INTEGER NOT NULL DEFAULT 0,
    "member_count_snapshot" INTEGER NOT NULL DEFAULT 0,
    "hourly_activity" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "community_analytics_daily_pkey" PRIMARY KEY ("community_id","date")
);

-- CreateIndex
CREATE INDEX "community_invites_invitee_id_status_idx" ON "community_invites"("invitee_id", "status");

-- CreateIndex
CREATE INDEX "community_invites_community_id_status_idx" ON "community_invites"("community_id", "status");

-- CreateIndex
CREATE INDEX "community_join_requests_community_id_status_idx" ON "community_join_requests"("community_id", "status");

-- CreateIndex
CREATE INDEX "community_join_requests_user_id_status_idx" ON "community_join_requests"("user_id", "status");

-- CreateIndex
CREATE INDEX "communities_is_recommended_idx" ON "communities"("is_recommended");

-- CreateIndex
CREATE INDEX "community_members_user_id_idx" ON "community_members"("user_id");

-- CreateIndex
CREATE INDEX "reports_community_id_status_created_at_idx" ON "reports"("community_id", "status", "created_at");

-- AddForeignKey
ALTER TABLE "community_tags" ADD CONSTRAINT "community_tags_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_guidelines" ADD CONSTRAINT "community_guidelines_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_invites" ADD CONSTRAINT "community_invites_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_join_requests" ADD CONSTRAINT "community_join_requests_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Raw SQL (Stage 5 plan WS1.4) — cross-row invariants Prisma can't express.
-- ============================================================================

-- One live invite / join-request per (community, user); history rows keep their status.
CREATE UNIQUE INDEX uq_community_invites_pending
  ON "community_invites" ("community_id", "invitee_id") WHERE "status" = 'pending';
CREATE UNIQUE INDEX uq_community_join_requests_pending
  ON "community_join_requests" ("community_id", "user_id") WHERE "status" = 'pending';

-- A user never invites themself.
ALTER TABLE "community_invites" ADD CONSTRAINT chk_no_self_invite
  CHECK ("inviter_id" <> "invitee_id");
