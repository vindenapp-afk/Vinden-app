-- CreateEnum
CREATE TYPE "github_connection_status" AS ENUM ('active', 'revoked');

-- CreateTable
CREATE TABLE "github_connections" (
    "user_id" UUID NOT NULL,
    "github_user_id" VARCHAR(32) NOT NULL,
    "login" VARCHAR(100) NOT NULL,
    "status" "github_connection_status" NOT NULL DEFAULT 'active',
    "access_token_enc" TEXT,
    "access_token_expires_at" TIMESTAMPTZ,
    "refresh_token_enc" TEXT,
    "refresh_token_expires_at" TIMESTAMPTZ,
    "connected_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "github_connections_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "github_connections_github_user_id_key" ON "github_connections"("github_user_id");

-- AddForeignKey
ALTER TABLE "github_connections" ADD CONSTRAINT "github_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

