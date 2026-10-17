ALTER TYPE "post_type" ADD VALUE IF NOT EXISTS 'podcast';
ALTER TYPE "post_type" ADD VALUE IF NOT EXISTS 'product';
ALTER TABLE "posts" ADD COLUMN "publication" JSONB;
ALTER TABLE "posts" ADD CONSTRAINT "publication_metadata_required"
  CHECK (post_type::text NOT IN ('podcast', 'product') OR publication IS NOT NULL);
