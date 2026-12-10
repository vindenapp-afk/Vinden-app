-- CreateTable
CREATE TABLE "assessment_reports" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "commit_sha" CHAR(40),
    "role_family" VARCHAR(20) NOT NULL,
    "version" VARCHAR(30) NOT NULL,
    "report" JSONB NOT NULL,
    "role_fit_score" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessment_reports_post_id_key" ON "assessment_reports"("post_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_reports_session_id_key" ON "assessment_reports"("session_id");

-- CreateIndex
CREATE INDEX "assessment_reports_user_id_idx" ON "assessment_reports"("user_id");

-- AddForeignKey
ALTER TABLE "assessment_reports" ADD CONSTRAINT "assessment_reports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_reports" ADD CONSTRAINT "assessment_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

