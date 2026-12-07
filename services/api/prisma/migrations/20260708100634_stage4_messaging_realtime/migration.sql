-- CreateEnum
CREATE TYPE "conversation_type" AS ENUM ('direct', 'group', 'community');

-- CreateEnum
CREATE TYPE "conversation_permission" AS ENUM ('everyone', 'admins');

-- CreateEnum
CREATE TYPE "conversation_role" AS ENUM ('member', 'admin');

-- CreateEnum
CREATE TYPE "message_content_type" AS ENUM ('text', 'image', 'audio', 'document', 'location');

-- CreateEnum
CREATE TYPE "message_deleted_scope" AS ENUM ('everyone');

-- CreateEnum
CREATE TYPE "message_notif_level" AS ENUM ('all', 'mentions');

-- CreateEnum
CREATE TYPE "device_platform" AS ENUM ('ios', 'android');

-- NOTE: `prisma migrate dev` wanted to DROP search_documents.tsv, its GIN index,
-- and post_tags_tag_trgm_idx here — all created via raw SQL in the Stage 3
-- migration and therefore invisible to schema.prisma. Those drops were removed
-- by hand so Stage 3 full-text/trigram search keeps working (same raw-SQL
-- carve-out pattern the Stage 3 migration itself uses).

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "last_active_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "type" "conversation_type" NOT NULL,
    "title" VARCHAR(120),
    "avatar_media_id" UUID,
    "community_id" UUID,
    "created_by" UUID,
    "send_permission" "conversation_permission" NOT NULL DEFAULT 'everyone',
    "add_permission" "conversation_permission" NOT NULL DEFAULT 'everyone',
    "direct_key" TEXT,
    "last_message_id" UUID,
    "last_message_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_participants" (
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "conversation_role" NOT NULL DEFAULT 'member',
    "is_muted" BOOLEAN NOT NULL DEFAULT false,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "notif_level" "message_notif_level" NOT NULL DEFAULT 'all',
    "show_read_receipts" BOOLEAN NOT NULL DEFAULT true,
    "last_read_message_id" UUID,
    "last_delivered_message_id" UUID,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_participants_pkey" PRIMARY KEY ("conversation_id","user_id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "content_type" "message_content_type" NOT NULL DEFAULT 'text',
    "content_body" VARCHAR(5000),
    "attachment_media_id" UUID,
    "location_lat" DOUBLE PRECISION,
    "location_lng" DOUBLE PRECISION,
    "client_nonce" VARCHAR(64),
    "reply_to_message_id" UUID,
    "forward_of_message_id" UUID,
    "link_preview" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,
    "deleted_scope" "message_deleted_scope",

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_hides" (
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_hides_pkey" PRIMARY KEY ("message_id","user_id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "platform" "device_platform" NOT NULL,
    "push_token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_community_id_key" ON "conversations"("community_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_direct_key_key" ON "conversations"("direct_key");

-- CreateIndex
CREATE INDEX "conversations_type_last_message_at_idx" ON "conversations"("type", "last_message_at" DESC);

-- CreateIndex
CREATE INDEX "conversation_participants_user_id_is_pinned_idx" ON "conversation_participants"("user_id", "is_pinned");

-- CreateIndex
CREATE INDEX "messages_conversation_id_id_idx" ON "messages"("conversation_id", "id" DESC);

-- CreateIndex
CREATE INDEX "message_hides_user_id_idx" ON "message_hides"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_devices_push_token_key" ON "user_devices"("push_token");

-- CreateIndex
CREATE INDEX "user_devices_user_id_idx" ON "user_devices"("user_id");

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_hides" ADD CONSTRAINT "message_hides_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Stage 4 raw SQL (appended; not expressible in schema.prisma)
-- Mirrors the Stage 2/3 pattern of hand-appended constraints/indexes.
-- ============================================================================

-- Retry dedupe: one message per (conversation, sender, nonce)
CREATE UNIQUE INDEX uq_messages_client_nonce
  ON "messages" ("conversation_id", "sender_id", "client_nonce")
  WHERE "client_nonce" IS NOT NULL;

-- direct conversations must have a direct_key; group/community must not
ALTER TABLE "conversations" ADD CONSTRAINT chk_direct_key_scope
  CHECK (("type" = 'direct') = ("direct_key" IS NOT NULL));

-- community conversations must point at a community; others must not
ALTER TABLE "conversations" ADD CONSTRAINT chk_community_scope
  CHECK (("type" = 'community') = ("community_id" IS NOT NULL));

-- a message never replies to / forwards itself
ALTER TABLE "messages" ADD CONSTRAINT chk_no_self_reply
  CHECK ("reply_to_message_id" IS NULL OR "reply_to_message_id" <> "id");
ALTER TABLE "messages" ADD CONSTRAINT chk_no_self_forward
  CHECK ("forward_of_message_id" IS NULL OR "forward_of_message_id" <> "id");

-- location messages carry both coordinates; others carry neither
ALTER TABLE "messages" ADD CONSTRAINT chk_location_pair
  CHECK (("location_lat" IS NULL) = ("location_lng" IS NULL));
