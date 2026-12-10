-- CreateTable
CREATE TABLE "sandbox_runs" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "commit_sha" CHAR(40) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "reason" VARCHAR(60),
    "stack" VARCHAR(20),
    "build_ok" BOOLEAN,
    "tests_passed" INTEGER,
    "tests_failed" INTEGER,
    "timed_out" BOOLEAN,
    "log_excerpt" TEXT,
    "durations" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sandbox_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sandbox_runs_post_id_created_at_idx" ON "sandbox_runs"("post_id", "created_at");

-- AddForeignKey
ALTER TABLE "sandbox_runs" ADD CONSTRAINT "sandbox_runs_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

