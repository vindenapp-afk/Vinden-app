CREATE TABLE "linked_profiles" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "provider" VARCHAR(20) NOT NULL,
  "external_id" VARCHAR(200) NOT NULL,
  "display_name" VARCHAR(200) NOT NULL,
  "connected_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "provider"),
  UNIQUE ("provider", "external_id")
);
