-- Remove Events, blogs/articles, podcast and product posts, billing, and the
-- campus-representative flag. Rows that use the removed enum values are deleted
-- (or re-bucketed) first, so the enum rewrites below cannot fail.

ALTER TABLE "posts" DROP CONSTRAINT IF EXISTS "publication_metadata_required";

DELETE FROM "search_documents" WHERE "entity_type" IN ('event', 'blog');
DELETE FROM "posts" WHERE "post_type"::text IN ('podcast', 'product', 'article', 'event');
DELETE FROM "reports" WHERE "entity_type"::text = 'event';
UPDATE "notifications" SET "category" = 'activities' WHERE "category"::text = 'events';
DELETE FROM "media_assets" WHERE "kind"::text = 'event_poster';


-- AlterEnum
BEGIN;
CREATE TYPE "media_kind_new" AS ENUM ('avatar', 'cover_image', 'post_media', 'company_banner', 'company_logo', 'chat_image', 'chat_audio', 'chat_document', 'resume', 'community_icon', 'community_cover');
ALTER TABLE "media_assets" ALTER COLUMN "kind" TYPE "media_kind_new" USING ("kind"::text::"media_kind_new");
ALTER TYPE "media_kind" RENAME TO "media_kind_old";
ALTER TYPE "media_kind_new" RENAME TO "media_kind";
DROP TYPE "media_kind_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "notification_category_new" AS ENUM ('activities', 'connections', 'mentions');
ALTER TABLE "notifications" ALTER COLUMN "category" TYPE "notification_category_new" USING ("category"::text::"notification_category_new");
ALTER TYPE "notification_category" RENAME TO "notification_category_old";
ALTER TYPE "notification_category_new" RENAME TO "notification_category";
DROP TYPE "notification_category_old";
COMMIT;

-- The work-feed partial index compares post_type to a typed literal, so it
-- must not exist while the column type is swapped.
DROP INDEX IF EXISTS "posts_work_feed_keyset_idx";

-- AlterEnum
BEGIN;
CREATE TYPE "post_type_new" AS ENUM ('text', 'media', 'work', 'job');
ALTER TABLE "posts" ALTER COLUMN "post_type" TYPE "post_type_new" USING ("post_type"::text::"post_type_new");
ALTER TYPE "post_type" RENAME TO "post_type_old";
ALTER TYPE "post_type_new" RENAME TO "post_type";
DROP TYPE "post_type_old";
COMMIT;

CREATE INDEX "posts_work_feed_keyset_idx" ON "posts" ("created_at" DESC, "id" DESC)
  WHERE "post_type" = 'work' AND "status" = 'published' AND "deleted_at" IS NULL;

-- AlterEnum
BEGIN;
CREATE TYPE "report_entity_type_new" AS ENUM ('post', 'comment', 'profile', 'community', 'job', 'company');
ALTER TABLE "reports" ALTER COLUMN "entity_type" TYPE "report_entity_type_new" USING ("entity_type"::text::"report_entity_type_new");
ALTER TYPE "report_entity_type" RENAME TO "report_entity_type_old";
ALTER TYPE "report_entity_type_new" RENAME TO "report_entity_type";
DROP TYPE "report_entity_type_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "blogs" DROP CONSTRAINT "blogs_post_id_fkey";

-- DropForeignKey
ALTER TABLE "events" DROP CONSTRAINT "events_company_id_fkey";

-- DropForeignKey
ALTER TABLE "event_speakers" DROP CONSTRAINT "event_speakers_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_guidelines" DROP CONSTRAINT "event_guidelines_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_tags" DROP CONSTRAINT "event_tags_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_attendees" DROP CONSTRAINT "event_attendees_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_attendees" DROP CONSTRAINT "event_attendees_user_id_fkey";

-- DropForeignKey
ALTER TABLE "event_saves" DROP CONSTRAINT "event_saves_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_saves" DROP CONSTRAINT "event_saves_user_id_fkey";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "is_campus_rep";

-- AlterTable
ALTER TABLE "user_notification_settings" DROP COLUMN "events";

-- AlterTable
ALTER TABLE "communities" DROP COLUMN "event_access",
DROP COLUMN "events_enabled";

-- AlterTable
ALTER TABLE "community_analytics_daily" DROP COLUMN "events_created",
DROP COLUMN "rsvps";

-- AlterTable
ALTER TABLE "posts" DROP COLUMN "publication";

-- DropTable
DROP TABLE "billing_accounts";

-- DropTable
DROP TABLE "billing_webhook_receipts";

-- DropTable
DROP TABLE "blogs";

-- DropTable
DROP TABLE "events";

-- DropTable
DROP TABLE "event_speakers";

-- DropTable
DROP TABLE "event_guidelines";

-- DropTable
DROP TABLE "event_tags";

-- DropTable
DROP TABLE "event_attendees";

-- DropTable
DROP TABLE "event_saves";

-- DropEnum
DROP TYPE "event_category";

-- DropEnum
DROP TYPE "event_type";

-- DropEnum
DROP TYPE "event_price_type";

-- DropEnum
DROP TYPE "event_status";

-- DropEnum
DROP TYPE "event_attendee_state";

