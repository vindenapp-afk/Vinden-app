-- Vinden becomes Jobs + Work. Remove messaging, connections, text and media
-- posts, post likes and reposts. Blocks move from user_connections into a
-- dedicated user_blocks table. Every privacy option that meant "my
-- connections" is remapped to the next stricter option, because connections
-- no longer exist. Data is rewritten first so the enum swaps below cannot fail.

-- 1. Keep blocks.
CREATE TABLE "user_blocks" (
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("blocker_id","blocked_id")
);

INSERT INTO "user_blocks" ("blocker_id", "blocked_id", "created_at")
SELECT "requested_by",
       CASE WHEN "requested_by" = "user_id" THEN "connection_id" ELSE "user_id" END,
       "created_at"
  FROM "user_connections"
 WHERE "state" = 'blocked'
ON CONFLICT DO NOTHING;

-- 2. Remove text and media posts (comments, saves, tags and work rows cascade).
DELETE FROM "search_documents"
 WHERE "entity_type" = 'post'
   AND "entity_id"::text IN (SELECT "id"::text FROM "posts" WHERE "post_type"::text IN ('text', 'media'));
DELETE FROM "reports"
 WHERE "entity_type"::text = 'post'
   AND "entity_id"::text IN (SELECT "id"::text FROM "posts" WHERE "post_type"::text IN ('text', 'media'));
DELETE FROM "posts" WHERE "post_type"::text IN ('text', 'media');

-- 3. Remap "connections" audiences to the next stricter option.
UPDATE "posts"      SET "visibility" = 'only_me' WHERE "visibility"::text = 'connections';
UPDATE "portfolios" SET "visibility" = 'only_me' WHERE "visibility"::text = 'connections';
UPDATE "user_privacy_settings" SET "posts_visibility" = 'communities' WHERE "posts_visibility"::text = 'connections';
UPDATE "user_privacy_settings" SET "community_visibility" = 'communities' WHERE "community_visibility"::text = 'connections';
UPDATE "user_privacy_settings" SET "contact_visibility" = 'no_one' WHERE "contact_visibility"::text = 'connections';

-- 4. Connection notifications and chat uploads have nothing left to point at.
DELETE FROM "notifications" WHERE "category"::text = 'connections';
DELETE FROM "media_assets" WHERE "kind"::text IN ('chat_image', 'chat_audio', 'chat_document');

-- AlterEnum
BEGIN;
CREATE TYPE "contact_visibility_new" AS ENUM ('public', 'no_one');
ALTER TABLE "public"."user_privacy_settings" ALTER COLUMN "contact_visibility" DROP DEFAULT;
ALTER TABLE "user_privacy_settings" ALTER COLUMN "contact_visibility" TYPE "contact_visibility_new" USING ("contact_visibility"::text::"contact_visibility_new");
ALTER TYPE "contact_visibility" RENAME TO "contact_visibility_old";
ALTER TYPE "contact_visibility_new" RENAME TO "contact_visibility";
DROP TYPE "public"."contact_visibility_old";
ALTER TABLE "user_privacy_settings" ALTER COLUMN "contact_visibility" SET DEFAULT 'no_one';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "media_kind_new" AS ENUM ('avatar', 'cover_image', 'post_media', 'company_banner', 'company_logo', 'resume', 'community_icon', 'community_cover');
ALTER TABLE "media_assets" ALTER COLUMN "kind" TYPE "media_kind_new" USING ("kind"::text::"media_kind_new");
ALTER TYPE "media_kind" RENAME TO "media_kind_old";
ALTER TYPE "media_kind_new" RENAME TO "media_kind";
DROP TYPE "public"."media_kind_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "notification_category_new" AS ENUM ('activities', 'mentions');
ALTER TABLE "notifications" ALTER COLUMN "category" TYPE "notification_category_new" USING ("category"::text::"notification_category_new");
ALTER TYPE "notification_category" RENAME TO "notification_category_old";
ALTER TYPE "notification_category_new" RENAME TO "notification_category";
DROP TYPE "public"."notification_category_old";
COMMIT;

-- The work-feed partial index compares post_type to a typed literal, so it
-- must not exist while the column type is swapped.
DROP INDEX IF EXISTS "posts_work_feed_keyset_idx";

-- AlterEnum
BEGIN;
CREATE TYPE "post_type_new" AS ENUM ('work', 'job');
ALTER TABLE "posts" ALTER COLUMN "post_type" TYPE "post_type_new" USING ("post_type"::text::"post_type_new");
ALTER TYPE "post_type" RENAME TO "post_type_old";
ALTER TYPE "post_type_new" RENAME TO "post_type";
DROP TYPE "public"."post_type_old";
COMMIT;

CREATE INDEX "posts_work_feed_keyset_idx" ON "posts" ("created_at" DESC, "id" DESC)
  WHERE "post_type" = 'work' AND "status" = 'published' AND "deleted_at" IS NULL;

-- AlterEnum
BEGIN;
CREATE TYPE "post_visibility_new" AS ENUM ('everyone', 'only_me');
ALTER TABLE "public"."portfolios" ALTER COLUMN "visibility" DROP DEFAULT;
ALTER TABLE "public"."posts" ALTER COLUMN "visibility" DROP DEFAULT;
ALTER TABLE "posts" ALTER COLUMN "visibility" TYPE "post_visibility_new" USING ("visibility"::text::"post_visibility_new");
ALTER TABLE "portfolios" ALTER COLUMN "visibility" TYPE "post_visibility_new" USING ("visibility"::text::"post_visibility_new");
ALTER TYPE "post_visibility" RENAME TO "post_visibility_old";
ALTER TYPE "post_visibility_new" RENAME TO "post_visibility";
DROP TYPE "public"."post_visibility_old";
ALTER TABLE "portfolios" ALTER COLUMN "visibility" SET DEFAULT 'everyone';
ALTER TABLE "posts" ALTER COLUMN "visibility" SET DEFAULT 'everyone';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "posts_visibility_new" AS ENUM ('everyone', 'communities');
ALTER TABLE "public"."user_privacy_settings" ALTER COLUMN "posts_visibility" DROP DEFAULT;
ALTER TABLE "user_privacy_settings" ALTER COLUMN "posts_visibility" TYPE "posts_visibility_new" USING ("posts_visibility"::text::"posts_visibility_new");
ALTER TYPE "posts_visibility" RENAME TO "posts_visibility_old";
ALTER TYPE "posts_visibility_new" RENAME TO "posts_visibility";
DROP TYPE "public"."posts_visibility_old";
ALTER TABLE "user_privacy_settings" ALTER COLUMN "posts_visibility" SET DEFAULT 'everyone';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "profile_community_visibility_new" AS ENUM ('everyone', 'communities', 'no_one');
ALTER TABLE "public"."user_privacy_settings" ALTER COLUMN "community_visibility" DROP DEFAULT;
ALTER TABLE "user_privacy_settings" ALTER COLUMN "community_visibility" TYPE "profile_community_visibility_new" USING ("community_visibility"::text::"profile_community_visibility_new");
ALTER TYPE "profile_community_visibility" RENAME TO "profile_community_visibility_old";
ALTER TYPE "profile_community_visibility_new" RENAME TO "profile_community_visibility";
DROP TYPE "public"."profile_community_visibility_old";
ALTER TABLE "user_privacy_settings" ALTER COLUMN "community_visibility" SET DEFAULT 'everyone';
COMMIT;

-- DropForeignKey
ALTER TABLE "conversation_participants" DROP CONSTRAINT "conversation_participants_conversation_id_fkey";

-- DropForeignKey
ALTER TABLE "conversation_participants" DROP CONSTRAINT "conversation_participants_user_id_fkey";

-- DropForeignKey
ALTER TABLE "linked_profiles" DROP CONSTRAINT "linked_profiles_user_id_fkey";

-- DropForeignKey
ALTER TABLE "message_hides" DROP CONSTRAINT "message_hides_message_id_fkey";

-- DropForeignKey
ALTER TABLE "messages" DROP CONSTRAINT "messages_conversation_id_fkey";

-- DropForeignKey
ALTER TABLE "messages" DROP CONSTRAINT "messages_sender_id_fkey";

-- DropForeignKey
ALTER TABLE "post_media" DROP CONSTRAINT "post_media_post_id_fkey";

-- DropForeignKey
ALTER TABLE "reactions" DROP CONSTRAINT "reactions_post_id_fkey";

-- DropForeignKey
ALTER TABLE "reactions" DROP CONSTRAINT "reactions_user_id_fkey";

-- DropForeignKey
ALTER TABLE "reposts" DROP CONSTRAINT "reposts_post_id_fkey";

-- DropForeignKey
ALTER TABLE "reposts" DROP CONSTRAINT "reposts_user_id_fkey";

-- DropForeignKey
ALTER TABLE "user_devices" DROP CONSTRAINT "user_devices_user_id_fkey";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "connection_count";

-- AlterTable
ALTER TABLE "posts" DROP COLUMN "is_repost_of",
DROP COLUMN "like_count",
DROP COLUMN "repost_count";

-- AlterTable
ALTER TABLE "user_notification_settings" DROP COLUMN "messages",
DROP COLUMN "new_connections";

-- AlterTable
ALTER TABLE "user_privacy_settings" ALTER COLUMN "contact_visibility" SET DEFAULT 'no_one';

-- DropTable
DROP TABLE "conversation_participants";

-- DropTable
DROP TABLE "conversations";

-- DropTable
DROP TABLE "message_hides";

-- DropTable
DROP TABLE "messages";

-- DropTable
DROP TABLE "post_media";

-- DropTable
DROP TABLE "reactions";

-- DropTable
DROP TABLE "reposts";

-- DropTable
DROP TABLE "user_connections";

-- DropTable
DROP TABLE "user_devices";

-- DropEnum
DROP TYPE "connection_state";

-- DropEnum
DROP TYPE "conversation_permission";

-- DropEnum
DROP TYPE "conversation_role";

-- DropEnum
DROP TYPE "conversation_type";

-- DropEnum
DROP TYPE "device_platform";

-- DropEnum
DROP TYPE "message_content_type";

-- DropEnum
DROP TYPE "message_deleted_scope";

-- DropEnum
DROP TYPE "message_notif_level";

-- DropEnum
DROP TYPE "reaction_type";

-- CreateIndex
CREATE INDEX "user_blocks_blocked_id_idx" ON "user_blocks"("blocked_id");

-- AddForeignKey
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

