-- CreateEnum
CREATE TYPE "role" AS ENUM ('student', 'founder', 'professional', 'freelancer');

-- CreateEnum
CREATE TYPE "employment_type" AS ENUM ('full_time', 'part_time', 'contract', 'internship', 'freelance');

-- CreateEnum
CREATE TYPE "work_mode" AS ENUM ('onsite', 'hybrid', 'remote');

-- CreateEnum
CREATE TYPE "connection_state" AS ENUM ('pending', 'accepted', 'blocked');

-- CreateEnum
CREATE TYPE "community_member_role" AS ENUM ('member', 'admin', 'moderator', 'analyst');

-- CreateEnum
CREATE TYPE "community_member_status" AS ENUM ('active', 'banned');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "about_me" VARCHAR(1500),
ADD COLUMN     "connection_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cover_image_url" TEXT,
ADD COLUMN     "headline" VARCHAR(100),
ADD COLUMN     "is_campus_rep" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_hatch_pro" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "pronouns" TEXT,
ADD COLUMN     "show_online_status" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "username" CITEXT;

-- CreateTable
CREATE TABLE "role_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "role" NOT NULL,
    "data" JSONB NOT NULL,
    "industry" TEXT,
    "stage" TEXT,
    "experience_level" TEXT,
    "primary_skill" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "role_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_topics" (
    "user_id" UUID NOT NULL,
    "topic_name" TEXT NOT NULL,

    CONSTRAINT "user_topics_pkey" PRIMARY KEY ("user_id","topic_name")
);

-- CreateTable
CREATE TABLE "user_experiences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "job_title" TEXT NOT NULL,
    "company" TEXT,
    "employment_type" "employment_type",
    "start_date" DATE,
    "end_date" DATE,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "location" TEXT,
    "work_mode" "work_mode",
    "description" VARCHAR(1000),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_educations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "institution" TEXT NOT NULL,
    "degree" TEXT,
    "course" TEXT,
    "start_date" DATE,
    "end_date" DATE,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(1000),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_educations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_skills" (
    "user_id" UUID NOT NULL,
    "skill" TEXT NOT NULL,

    CONSTRAINT "user_skills_pkey" PRIMARY KEY ("user_id","skill")
);

-- CreateTable
CREATE TABLE "user_social_links" (
    "user_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "url" TEXT NOT NULL,

    CONSTRAINT "user_social_links_pkey" PRIMARY KEY ("user_id","platform")
);

-- CreateTable
CREATE TABLE "user_connections" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "state" "connection_state" NOT NULL,
    "requested_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "user_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_log" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "activity_type" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "display_string" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communities" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1500),
    "profile_media_id" UUID,
    "visibility" TEXT NOT NULL DEFAULT 'public',
    "member_count" INTEGER NOT NULL DEFAULT 0,
    "is_recommended" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "communities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "community_members" (
    "community_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "community_member_role" NOT NULL DEFAULT 'member',
    "status" "community_member_status" NOT NULL DEFAULT 'active',
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_members_pkey" PRIMARY KEY ("community_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "role_profiles_user_id_role_key" ON "role_profiles"("user_id", "role");

-- CreateIndex
CREATE INDEX "user_experiences_user_id_idx" ON "user_experiences"("user_id");

-- CreateIndex
CREATE INDEX "user_educations_user_id_idx" ON "user_educations"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_social_links_platform_url_key" ON "user_social_links"("platform", "url");

-- CreateIndex
CREATE INDEX "user_connections_user_id_state_idx" ON "user_connections"("user_id", "state");

-- CreateIndex
CREATE INDEX "user_connections_connection_id_state_idx" ON "user_connections"("connection_id", "state");

-- CreateIndex
CREATE INDEX "activity_log_user_id_created_at_idx" ON "activity_log"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "role_profiles" ADD CONSTRAINT "role_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_topics" ADD CONSTRAINT "user_topics_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_experiences" ADD CONSTRAINT "user_experiences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_educations" ADD CONSTRAINT "user_educations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_skills" ADD CONSTRAINT "user_skills_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_social_links" ADD CONSTRAINT "user_social_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_members" ADD CONSTRAINT "community_members_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_members" ADD CONSTRAINT "community_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex for username (restored after bypassing Prisma warning)
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- No self-connection
ALTER TABLE "user_connections" ADD CONSTRAINT chk_no_self_connect CHECK ("user_id" <> "connection_id");

-- Exactly one row per unordered pair (blocks duplicate requests in either direction)
CREATE UNIQUE INDEX uq_connection_pair ON "user_connections"
  (LEAST("user_id","connection_id"), GREATEST("user_id","connection_id"));
