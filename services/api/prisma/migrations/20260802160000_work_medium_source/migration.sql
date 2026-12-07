-- Vinden — Medium article verification (ai-service/Research.md §Medium).
--
-- A work can now cite a Medium post as its verifiable source. `medium_url` sits
-- alongside `docs_url` on portfolios (both are "an article somewhere public"),
-- and the report records `medium` as the source type it was scored from.
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PG 12+ so long as
-- the new label is not USED in the same transaction — it is not here.
ALTER TYPE "work_verification_source_type" ADD VALUE IF NOT EXISTS 'medium';

ALTER TABLE "portfolios" ADD COLUMN IF NOT EXISTS "medium_url" TEXT;
