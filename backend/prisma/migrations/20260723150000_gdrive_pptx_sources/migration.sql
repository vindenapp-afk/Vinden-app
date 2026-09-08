-- Vinden source expansion: PPTX uploads + Google Docs/Slides URLs.
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PostgreSQL 16
-- as long as the new values are not used in the same transaction (they aren't).
ALTER TYPE "work_verification_source_type" ADD VALUE IF NOT EXISTS 'pptx';
ALTER TYPE "work_verification_source_type" ADD VALUE IF NOT EXISTS 'gdoc';
ALTER TYPE "work_verification_source_type" ADD VALUE IF NOT EXISTS 'gslides';

-- Google Docs/Slides source link on the work itself.
ALTER TABLE "portfolios" ADD COLUMN IF NOT EXISTS "docs_url" TEXT;
