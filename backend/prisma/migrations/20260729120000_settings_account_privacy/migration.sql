-- Settings · Account + Privacy & Visibility. Backs the Settings screens shipped
-- in the frontend (settings/account.tsx, settings/privacy.tsx,
-- settings/communities-feed.tsx), which had no persistence behind them.
--
-- Hand-authored rather than generated: `prisma migrate dev` diffs against a
-- shadow DB and wants to DROP the Stage 3 raw-SQL FTS objects
-- (search_documents.tsv, the pg_trgm indexes) that schema.prisma cannot see.
-- Apply with `prisma migrate deploy`. migration.test.ts guards the replay.

-- 1. Account fields. All nullable — every existing row is a valid "not set yet",
--    so no backfill and no DEFAULT is needed on these populated tables.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mobile" VARCHAR(20);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "country_code" VARCHAR(8);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "display_language" VARCHAR(40);

-- 2. Journey point (Settings · Communities & Feed). Free-text against a
--    curated client-side list, not an enum — the list is expected to churn.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "journey_point" VARCHAR(40);

-- 3. Visibility enums.
DO $$ BEGIN
  CREATE TYPE "posts_visibility" AS ENUM ('everyone', 'communities', 'connections');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- NB: named profile_community_visibility, not community_visibility — the latter
-- is already taken by Community.visibility (public/private).
DO $$ BEGIN
  CREATE TYPE "profile_community_visibility" AS ENUM ('everyone', 'communities', 'connections', 'no_one');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "contact_visibility" AS ENUM ('public', 'connections', 'no_one');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Privacy settings. 1:1 with users, created lazily on first write — mirrors
--    user_notification_settings. A missing row means "defaults", so users who
--    never open the screen keep today's behaviour (nothing newly hidden).
CREATE TABLE IF NOT EXISTS "user_privacy_settings" (
  "user_id"              UUID NOT NULL,
  "show_email"           BOOLEAN NOT NULL DEFAULT false,
  "show_phone"           BOOLEAN NOT NULL DEFAULT false,
  "show_location"        BOOLEAN NOT NULL DEFAULT true,
  "show_school"          BOOLEAN NOT NULL DEFAULT true,
  "show_companies"       BOOLEAN NOT NULL DEFAULT true,
  "posts_visibility"     "posts_visibility" NOT NULL DEFAULT 'everyone',
  "community_visibility" "profile_community_visibility" NOT NULL DEFAULT 'everyone',
  "contact_visibility"   "contact_visibility" NOT NULL DEFAULT 'connections',
  "updated_at"           TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "user_privacy_settings_pkey" PRIMARY KEY ("user_id")
);

DO $$ BEGIN
  ALTER TABLE "user_privacy_settings"
    ADD CONSTRAINT "user_privacy_settings_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
