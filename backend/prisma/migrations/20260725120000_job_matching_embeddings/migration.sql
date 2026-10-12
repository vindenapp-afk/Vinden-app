-- Job matching: Work-section + résumé driven ranking.
--
-- pgvector backs the semantic half of the score. Local dev must run the
-- pgvector/pgvector:pg16 image (plain postgres:16-alpine has no `vector`);
-- RDS PostgreSQL 16 ships pgvector; migrations run as the rds_superuser master.
CREATE EXTENSION IF NOT EXISTS "vector";

-- One vector per job, derived from role title + skills + description.
CREATE TABLE "job_embeddings" (
    "job_id" UUID NOT NULL,
    -- Nullable: a row may exist with only a content hash when no embedding key
    -- is configured, in which case matching degrades to lexical-only.
    "embedding" vector(1024),
    "model" VARCHAR(60) NOT NULL,
    -- sha256 of the embedded text; lets the backfill skip untouched jobs.
    "content_hash" VARCHAR(64) NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_embeddings_pkey" PRIMARY KEY ("job_id")
);

-- One profile per seeker, assembled from verified work skills, résumé
-- keywords, claimed work skills and profile skills (weights in
-- src/lib/matching/match-scoring.ts).
CREATE TABLE "seeker_match_profiles" (
    "user_id" UUID NOT NULL,
    "embedding" vector(1024),
    -- WeightedSkill[]: {skill, weight, source, verified}
    "skills" JSONB NOT NULL DEFAULT '[]',
    -- family → normalised share; drives the discipline guard.
    "families" JSONB NOT NULL DEFAULT '{}',
    "content_hash" VARCHAR(64) NOT NULL,
    "model" VARCHAR(60),
    "skill_count" INTEGER NOT NULL DEFAULT 0,
    "verified_skill_count" INTEGER NOT NULL DEFAULT 0,
    "has_resume" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seeker_match_profiles_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "job_embeddings"
    ADD CONSTRAINT "job_embeddings_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "seeker_match_profiles"
    ADD CONSTRAINT "seeker_match_profiles_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- NO ANN (HNSW/IVFFlat) index on purpose. The feed always applies hard
-- predicates first (status, soft-delete, per-viewer job_hides, preference
-- filters), and pgvector applies ANN before those filters — which drops
-- eligible rows and makes recall depend on how selective the viewer's
-- preferences are. Exact search over the already-filtered set is correct and
-- fast while active jobs number in the thousands. Revisit at ~100k.
