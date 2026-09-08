-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "post_type" AS ENUM ('text', 'media', 'article', 'work', 'event');

-- CreateEnum
CREATE TYPE "post_visibility" AS ENUM ('everyone', 'connections', 'only_me');

-- CreateEnum
CREATE TYPE "post_status" AS ENUM ('published', 'draft', 'scheduled');

-- CreateEnum
CREATE TYPE "reaction_type" AS ENUM ('like', 'celebrate', 'support', 'love', 'insightful', 'funny');

-- CreateEnum
CREATE TYPE "work_type" AS ENUM ('case_study', 'research', 'code', 'marketing', 'other');

-- CreateEnum
CREATE TYPE "project_category" AS ENUM ('open_source', 'academic', 'company', 'startup', 'other');

-- CreateEnum
CREATE TYPE "report_entity_type" AS ENUM ('post', 'comment', 'profile', 'community', 'event', 'job');

-- CreateEnum
CREATE TYPE "report_status" AS ENUM ('pending', 'reviewed', 'actioned', 'dismissed');

-- CreateTable
CREATE TABLE "posts" (
    "id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "post_type" "post_type" NOT NULL,
    "content_text" VARCHAR(10000),
    "visibility" "post_visibility" NOT NULL DEFAULT 'everyone',
    "community_id" UUID,
    "location" TEXT,
    "status" "post_status" NOT NULL DEFAULT 'published',
    "scheduled_for" TIMESTAMPTZ,
    "is_repost_of" UUID,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "comment_count" INTEGER NOT NULL DEFAULT 0,
    "repost_count" INTEGER NOT NULL DEFAULT 0,
    "share_count" INTEGER NOT NULL DEFAULT 0,
    "save_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "edited_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_media" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,

    CONSTRAINT "post_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_tags" (
    "post_id" UUID NOT NULL,
    "tag" TEXT NOT NULL,

    CONSTRAINT "post_tags_pkey" PRIMARY KEY ("post_id","tag")
);

-- CreateTable
CREATE TABLE "blogs" (
    "post_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(300),
    "content_md" TEXT NOT NULL,
    "cover_media_id" UUID,

    CONSTRAINT "blogs_pkey" PRIMARY KEY ("post_id")
);

-- CreateTable
CREATE TABLE "portfolios" (
    "post_id" UUID NOT NULL,
    "title" VARCHAR(50) NOT NULL,
    "short_description" VARCHAR(100),
    "work_type" "work_type" NOT NULL,
    "start_date" DATE,
    "end_date" DATE,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "self_project" BOOLEAN NOT NULL DEFAULT false,
    "visibility" "post_visibility" NOT NULL DEFAULT 'everyone',
    "cover_media_id" UUID,
    "project_id" UUID,
    "github_url" TEXT,
    "figma_url" TEXT,
    "youtube_url" TEXT,

    CONSTRAINT "portfolios_pkey" PRIMARY KEY ("post_id")
);

-- CreateTable
CREATE TABLE "portfolio_blocks" (
    "id" UUID NOT NULL,
    "portfolio_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "block_type" TEXT NOT NULL,
    "content_text" TEXT,
    "media_id" UUID,
    "meta" JSONB,

    CONSTRAINT "portfolio_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "logo_media_id" UUID,
    "category" "project_category" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portfolio_contributors" (
    "portfolio_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "portfolio_contributors_pkey" PRIMARY KEY ("portfolio_id","user_id")
);

-- CreateTable
CREATE TABLE "reactions" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reaction_type" "reaction_type" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "parent_comment_id" UUID,
    "content_text" VARCHAR(1000) NOT NULL,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_reactions" (
    "comment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "comment_reactions_pkey" PRIMARY KEY ("comment_id","user_id")
);

-- CreateTable
CREATE TABLE "post_saves" (
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_saves_pkey" PRIMARY KEY ("post_id","user_id")
);

-- CreateTable
CREATE TABLE "reposts" (
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reposts_pkey" PRIMARY KEY ("post_id","user_id")
);

-- CreateTable
CREATE TABLE "post_author_mutes" (
    "muter_id" UUID NOT NULL,
    "muted_author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_author_mutes_pkey" PRIMARY KEY ("muter_id","muted_author_id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "entity_type" "report_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "detail" TEXT,
    "status" "report_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_documents" (
    "id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "title" TEXT,
    "body" TEXT,
    "author_id" UUID,
    "visibility" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "search_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_recent_searches" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "query" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_recent_searches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "posts_visibility_created_at_idx" ON "posts"("visibility", "created_at" DESC);

-- CreateIndex
CREATE INDEX "posts_author_id_created_at_idx" ON "posts"("author_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "posts_community_id_created_at_idx" ON "posts"("community_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "posts_status_scheduled_for_idx" ON "posts"("status", "scheduled_for");

-- CreateIndex
CREATE INDEX "post_media_post_id_idx" ON "post_media"("post_id");

-- CreateIndex
CREATE UNIQUE INDEX "post_media_post_id_ordinal_key" ON "post_media"("post_id", "ordinal");

-- CreateIndex
CREATE INDEX "post_tags_tag_idx" ON "post_tags"("tag");

-- CreateIndex
CREATE INDEX "portfolio_blocks_portfolio_id_idx" ON "portfolio_blocks"("portfolio_id");

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_blocks_portfolio_id_ordinal_key" ON "portfolio_blocks"("portfolio_id", "ordinal");

-- CreateIndex
CREATE INDEX "projects_owner_id_idx" ON "projects"("owner_id");

-- CreateIndex
CREATE INDEX "reactions_post_id_idx" ON "reactions"("post_id");

-- CreateIndex
CREATE UNIQUE INDEX "reactions_post_id_user_id_key" ON "reactions"("post_id", "user_id");

-- CreateIndex
CREATE INDEX "comments_post_id_created_at_idx" ON "comments"("post_id", "created_at");

-- CreateIndex
CREATE INDEX "comments_parent_comment_id_idx" ON "comments"("parent_comment_id");

-- CreateIndex
CREATE INDEX "post_saves_user_id_created_at_idx" ON "post_saves"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "post_author_mutes_muter_id_idx" ON "post_author_mutes"("muter_id");

-- CreateIndex
CREATE INDEX "reports_entity_type_entity_id_idx" ON "reports"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_entity_type_entity_id_key" ON "reports"("reporter_id", "entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_entity_type_entity_id_key" ON "search_documents"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "user_recent_searches_user_id_created_at_idx" ON "user_recent_searches"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_recent_searches_user_id_query_key" ON "user_recent_searches"("user_id", "query");

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_media" ADD CONSTRAINT "post_media_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_tags" ADD CONSTRAINT "post_tags_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blogs" ADD CONSTRAINT "blogs_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_blocks" ADD CONSTRAINT "portfolio_blocks_portfolio_id_fkey" FOREIGN KEY ("portfolio_id") REFERENCES "portfolios"("post_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_contributors" ADD CONSTRAINT "portfolio_contributors_portfolio_id_fkey" FOREIGN KEY ("portfolio_id") REFERENCES "portfolios"("post_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_comment_id_fkey" FOREIGN KEY ("parent_comment_id") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reactions" ADD CONSTRAINT "comment_reactions_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reactions" ADD CONSTRAINT "comment_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_saves" ADD CONSTRAINT "post_saves_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_saves" ADD CONSTRAINT "post_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reposts" ADD CONSTRAINT "reposts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reposts" ADD CONSTRAINT "reposts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_recent_searches" ADD CONSTRAINT "user_recent_searches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Stage 3 raw SQL (appended; not expressible in schema.prisma)
-- Mirrors the Stage 2 pattern of hand-appended constraints/indexes.
-- ============================================================================

-- Repost must point at a different post (never itself)
ALTER TABLE "posts" ADD CONSTRAINT chk_repost_self
  CHECK ("is_repost_of" IS NULL OR "is_repost_of" <> "id");

-- Comment thread depth guard (0..2 = 3 levels); app also enforces on insert
ALTER TABLE "comments" ADD CONSTRAINT chk_comment_depth
  CHECK ("depth" BETWEEN 0 AND 2);

-- Full-text search: generated tsvector on the search projection + GIN index.
-- Postgres maintains the vector; the indexer worker only writes title/body.
ALTER TABLE "search_documents"
  ADD COLUMN "tsv" tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('english', coalesce("body", '')), 'B')
  ) STORED;
CREATE INDEX search_documents_tsv_idx ON "search_documents" USING GIN ("tsv");

-- Trigram indexes for prefix/fuzzy people & tag search.
-- username is citext; the `%` similarity operator is text-only, so index the
-- text cast to match the search query (`username::text % $q`).
CREATE INDEX users_username_trgm_idx ON "users" USING GIN (("username"::text) gin_trgm_ops);
CREATE INDEX users_name_trgm_idx ON "users" USING GIN
  ((coalesce("first_name", '') || ' ' || coalesce("last_name", '')) gin_trgm_ops);
CREATE INDEX post_tags_tag_trgm_idx ON "post_tags" USING GIN ("tag" gin_trgm_ops);

-- Partial index: only published, non-deleted posts participate in feed reads
CREATE INDEX posts_feed_published_idx ON "posts" ("created_at" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;
