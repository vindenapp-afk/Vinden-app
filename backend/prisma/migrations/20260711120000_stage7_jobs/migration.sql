-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('draft', 'active', 'closed');

-- CreateEnum
CREATE TYPE "job_urgency" AS ENUM ('none', 'hiring_urgently');

-- CreateEnum
CREATE TYPE "salary_period" AS ENUM ('yearly', 'monthly', 'hourly');

-- CreateEnum
CREATE TYPE "application_status" AS ENUM ('applied', 'under_review', 'shortlisted', 'interview', 'offered', 'rejected');

-- CreateEnum
CREATE TYPE "resume_parse_status" AS ENUM ('processing', 'ready', 'failed');

-- AlterEnum
-- Additive value for the Jobs spec's Co-Founder job type. Safe on PG16 inside a
-- transaction because the new value is not referenced elsewhere in this migration.
ALTER TYPE "employment_type" ADD VALUE 'co_founder';

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "logo_media_id" UUID,
    "tagline" VARCHAR(160),
    "industry_tags" JSONB NOT NULL DEFAULT '[]',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "role_title" VARCHAR(120) NOT NULL,
    "employment_type" "employment_type" NOT NULL,
    "work_mode" "work_mode" NOT NULL,
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "salary_currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "salary_period" "salary_period" NOT NULL DEFAULT 'yearly',
    "visa_sponsorship" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(10000),
    "urgency" "job_urgency" NOT NULL DEFAULT 'none',
    "hiring_contact_id" UUID NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'draft',
    "posted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_skills_required" (
    "job_id" UUID NOT NULL,
    "skill" VARCHAR(60) NOT NULL,

    CONSTRAINT "job_skills_required_pkey" PRIMARY KEY ("job_id","skill")
);

-- CreateTable
CREATE TABLE "job_locations" (
    "job_id" UUID NOT NULL,
    "location" VARCHAR(120) NOT NULL,

    CONSTRAINT "job_locations_pkey" PRIMARY KEY ("job_id","location")
);

-- CreateTable
CREATE TABLE "job_saves" (
    "job_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_saves_pkey" PRIMARY KEY ("job_id","user_id")
);

-- CreateTable
CREATE TABLE "job_hides" (
    "job_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_hides_pkey" PRIMARY KEY ("job_id","user_id")
);

-- CreateTable
CREATE TABLE "job_applications" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "applicant_id" UUID NOT NULL,
    "resume_media_id" UUID NOT NULL,
    "cover_letter" VARCHAR(2000),
    "status" "application_status" NOT NULL DEFAULT 'applied',
    "match_score" INTEGER,
    "skill_match_score" INTEGER,
    "portfolio_relevance_score" INTEGER,
    "applied_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "job_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_preferences" (
    "user_id" UUID NOT NULL,
    "role" VARCHAR(120),
    "location" VARCHAR(120),
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "skills" JSONB NOT NULL DEFAULT '[]',
    "work_modes" JSONB NOT NULL DEFAULT '[]',
    "markets" JSONB NOT NULL DEFAULT '[]',
    "job_types" JSONB NOT NULL DEFAULT '[]',
    "experience" VARCHAR(40),
    "company_size" VARCHAR(40),
    "investment_stage" VARCHAR(40),
    "only_remote" BOOLEAN NOT NULL DEFAULT false,
    "only_responsive" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "job_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "candidate_resumes" (
    "user_id" UUID NOT NULL,
    "resume_media_id" UUID NOT NULL,
    "status" "resume_parse_status" NOT NULL DEFAULT 'processing',
    "keywords" JSONB NOT NULL DEFAULT '[]',
    "failure_reason" VARCHAR(200),
    "parsed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "candidate_resumes_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "jobs_status_posted_at_idx" ON "jobs"("status", "posted_at" DESC);

-- CreateIndex
CREATE INDEX "jobs_company_id_idx" ON "jobs"("company_id");

-- CreateIndex
CREATE INDEX "job_skills_required_skill_idx" ON "job_skills_required"("skill");

-- CreateIndex
CREATE INDEX "job_saves_user_id_idx" ON "job_saves"("user_id");

-- CreateIndex
CREATE INDEX "job_hides_user_id_idx" ON "job_hides"("user_id");

-- CreateIndex
CREATE INDEX "job_applications_applicant_id_applied_at_idx" ON "job_applications"("applicant_id", "applied_at" DESC);

-- CreateIndex
CREATE INDEX "job_applications_job_id_match_score_idx" ON "job_applications"("job_id", "match_score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "job_applications_job_id_applicant_id_key" ON "job_applications"("job_id", "applicant_id");

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_hiring_contact_id_fkey" FOREIGN KEY ("hiring_contact_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_skills_required" ADD CONSTRAINT "job_skills_required_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_locations" ADD CONSTRAINT "job_locations_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_saves" ADD CONSTRAINT "job_saves_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_saves" ADD CONSTRAINT "job_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_hides" ADD CONSTRAINT "job_hides_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_hides" ADD CONSTRAINT "job_hides_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_preferences" ADD CONSTRAINT "job_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_resumes" ADD CONSTRAINT "candidate_resumes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---- Stage 7 raw-SQL invariants (arch §14.5) — validation the schema language can't express.
ALTER TABLE "jobs" ADD CONSTRAINT chk_job_salary_nonneg
  CHECK (("salary_min" IS NULL OR "salary_min" >= 0) AND ("salary_max" IS NULL OR "salary_max" >= 0));
ALTER TABLE "jobs" ADD CONSTRAINT chk_job_salary_order
  CHECK ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max");
ALTER TABLE "job_preferences" ADD CONSTRAINT chk_jobpref_salary_nonneg
  CHECK (("salary_min" IS NULL OR "salary_min" >= 0) AND ("salary_max" IS NULL OR "salary_max" >= 0));
ALTER TABLE "job_preferences" ADD CONSTRAINT chk_jobpref_salary_order
  CHECK ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max");
ALTER TABLE "job_applications" ADD CONSTRAINT chk_application_scores
  CHECK (("match_score" IS NULL OR "match_score" BETWEEN 0 AND 100)
     AND ("skill_match_score" IS NULL OR "skill_match_score" BETWEEN 0 AND 100)
     AND ("portfolio_relevance_score" IS NULL OR "portfolio_relevance_score" BETWEEN 0 AND 100));
