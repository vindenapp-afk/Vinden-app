-- Stage 10 (WS6.2): align the feed partial indexes with the keysets that
-- actually run. Surfaced by the query-plan pins (test/integration/query-plans.test.ts).
--
-- Raw SQL only: Prisma has no partial-index syntax, so — like the Stage 3 FTS
-- tsv column and the pg_trgm indexes — these live in the migration history and
-- are invisible to schema.prisma. Never let `prisma migrate dev` drop them;
-- migration.test.ts guards that they survive a full replay.

-- 1. Home / profile feed. Stage 3 shipped posts_feed_published_idx on
--    ("created_at" DESC) with this same predicate, but every feed keyset orders
--    by (created_at DESC, id DESC) and paginates on the row comparison
--    (p.created_at, p.id) < (?, ?). With only the leading column indexed,
--    Postgres has to re-sort each created_at group and apply `id` as a filter.
--    Adding the tiebreaker makes the index order match the query order exactly,
--    so LIMIT n stops after n index tuples.
CREATE INDEX IF NOT EXISTS "posts_feed_keyset_idx"
  ON "posts" ("created_at" DESC, "id" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;

--    The Stage 3 index is now a strict prefix of the one above — it can serve
--    nothing the new index cannot, and posts is the highest-write table in the
--    schema, so keeping both would cost every insert for no read benefit.
DROP INDEX IF EXISTS "posts_feed_published_idx";

-- 2. Ranked work feed. The recommended pool scans works only
--    (post_type='work') and takes the 500 most recent before its anchor. Works
--    are a small fraction of all posts, so scanning the index above and
--    filtering would read — and discard — most of the table before filling the
--    pool. A second partial index keeps that scan proportional to the number of
--    works rather than the number of posts.
CREATE INDEX IF NOT EXISTS "posts_work_feed_keyset_idx"
  ON "posts" ("created_at" DESC, "id" DESC)
  WHERE "post_type" = 'work' AND "status" = 'published' AND "deleted_at" IS NULL;
