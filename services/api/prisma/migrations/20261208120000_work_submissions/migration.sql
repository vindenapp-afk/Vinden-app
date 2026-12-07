-- CreateTable
CREATE TABLE "work_submissions" (
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "github_repo_id" VARCHAR(32) NOT NULL,
    "repo_full_name" VARCHAR(200) NOT NULL,
    "repo_url" VARCHAR(300) NOT NULL,
    "branch" VARCHAR(255) NOT NULL,
    "commit_sha" CHAR(40) NOT NULL,
    "locked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_submissions_pkey" PRIMARY KEY ("post_id")
);

-- CreateIndex
CREATE INDEX "work_submissions_user_id_idx" ON "work_submissions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_submissions_user_id_github_repo_id_commit_sha_key" ON "work_submissions"("user_id", "github_repo_id", "commit_sha");

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

