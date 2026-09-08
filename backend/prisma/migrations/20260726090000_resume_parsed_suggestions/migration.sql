-- Résumé parse now also returns structured form-fill hints (role, location,
-- years of experience) alongside the matching keywords, so Job Preferences can
-- be pre-filled instead of asking the user to retype what their CV already says.
--
-- SUGGESTIONS ONLY: `job_preferences` remains the source of truth for what the
-- feed filters on. This column just seeds the form on first visit.
ALTER TABLE "candidate_resumes"
    ADD COLUMN "suggestions" JSONB NOT NULL DEFAULT '{}';
