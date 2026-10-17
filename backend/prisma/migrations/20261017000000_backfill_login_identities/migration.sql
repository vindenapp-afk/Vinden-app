-- Login identities: record every existing login method in `identities`
-- (provider + provider subject), which until now was created but never filled.
-- Session tokens keep using users.clerk_id, so this changes no login.
-- Idempotent: re-running inserts nothing new.

-- Google accounts: users.clerk_id = 'google_<sub>'.
INSERT INTO "identities" ("id", "user_id", "provider", "provider_sub", "email", "created_at")
SELECT gen_random_uuid(), u."id", 'google'::"identity_provider", substr(u."clerk_id", 8), u."primary_email", u."created_at"
FROM "users" u
WHERE u."clerk_id" LIKE 'google\_%' ESCAPE '\'
  AND u."deleted_at" IS NULL
ON CONFLICT ("provider", "provider_sub") DO NOTHING;

-- Verified email/password accounts: users.clerk_id = 'email_<address>'.
-- Pending sign-ups (email not verified yet) get theirs when they verify.
INSERT INTO "identities" ("id", "user_id", "provider", "provider_sub", "email", "created_at")
SELECT gen_random_uuid(), u."id", 'email'::"identity_provider", lower(substr(u."clerk_id", 7)), u."primary_email", u."created_at"
FROM "users" u
WHERE u."clerk_id" LIKE 'email\_%' ESCAPE '\'
  AND u."email_verified_at" IS NOT NULL
  AND u."deleted_at" IS NULL
ON CONFLICT ("provider", "provider_sub") DO NOTHING;

-- Google had verified these addresses when the accounts were created.
UPDATE "users"
SET "email_verified_at" = "created_at"
WHERE "clerk_id" LIKE 'google\_%' ESCAPE '\'
  AND "email_verified_at" IS NULL
  AND "deleted_at" IS NULL;

-- Lookups by user (account deletion, linking) without a sequential scan.
CREATE INDEX IF NOT EXISTS "identities_user_id_idx" ON "identities" ("user_id");
