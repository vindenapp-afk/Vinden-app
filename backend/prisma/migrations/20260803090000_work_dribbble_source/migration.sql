-- Vinden — Dribbble shot verification (ai-service/Research.md §Dribbble).
--
-- A work can now cite a Dribbble shot as its verifiable source. `dribbble_url`
-- sits alongside `medium_url` on portfolios (both are "a post on a public
-- platform with a byline"), and the report records `dribbble` as the source
-- type it was scored from.
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PG 12+ so long as
-- the new label is not USED in the same transaction — it is not here.
ALTER TYPE "work_verification_source_type" ADD VALUE IF NOT EXISTS 'dribbble';

ALTER TABLE "portfolios" ADD COLUMN IF NOT EXISTS "dribbble_url" TEXT;

-- Dribbble needs BOTH links. Its shot pages sit behind an AWS WAF JS challenge
-- that no server-side client can pass, so the owning profile's shot grid is
-- the only readable proof that the shot belongs to the author.
ALTER TABLE "portfolios" ADD COLUMN IF NOT EXISTS "dribbble_profile_url" TEXT;
