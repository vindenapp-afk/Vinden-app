/**
 * Backfills job-matching vectors for data that predates the matching feature
 * (or that was written while the embedding sidecar was down).
 *
 *   jobs     → job_embeddings        (every listable job)
 *   seekers  → seeker_match_profiles (every user with work skills or a résumé)
 *
 * Idempotent: both paths hash the embedded text and skip rows whose text is
 * unchanged, so re-running costs one cheap SELECT per row and no API calls.
 *
 * Embeddings are OPTIONAL. With no key configured the sidecar answers 503, the
 * skill profiles are still written (with NULL vectors) and matching runs
 * lexical + family only — so this is worth running either way.
 *
 * MatchIndexService is constructed by hand rather than through Nest: booting
 * AppModule for a one-off script drags in the WebSocket gateway, BullMQ workers
 * and the scheduler's repeatable jobs, which hang a bare application context.
 * The service only needs Prisma and a `get(key)` config, so this stays honest
 * while keeping ONE implementation of the indexing logic.
 * (Matches the bare-PrismaClient convention in scripts/delete-user.ts.)
 *
 * Usage:
 *   npx ts-node scripts/backfill-match-index.ts            # jobs + seekers
 *   npx ts-node scripts/backfill-match-index.ts jobs
 *   npx ts-node scripts/backfill-match-index.ts seekers
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { MatchIndexService } from '../src/modules/jobs/match-index.service';

const CONFIG: Record<string, string> = {
  AI_SERVICE_URL: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
  AI_SERVICE_TOKEN: process.env.AI_SERVICE_TOKEN ?? 'dev-ai-service-token',
  EMBED_MODEL: process.env.EMBED_MODEL ?? 'llama-text-embed-v2',
};

async function main() {
  const target = (process.argv[2] ?? 'all').toLowerCase();
  if (!['all', 'jobs', 'seekers'].includes(target)) {
    console.error(`Unknown target "${target}" — expected all | jobs | seekers`);
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const config = { get: (k: string) => CONFIG[k] };
  const index = new MatchIndexService(prisma as never, config as never);

  try {
    if (target === 'all' || target === 'jobs') {
      const jobs = await prisma.job.findMany({
        where: { deletedAt: null, status: { in: ['active', 'paused', 'closed'] } },
        select: { id: true },
        orderBy: { postedAt: 'desc' },
      });
      console.log(`Indexing ${jobs.length} jobs…`);
      let written = 0;
      for (const [i, j] of jobs.entries()) {
        if (await index.indexJob(j.id)) written++;
        if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${jobs.length}`);
      }
      console.log(`✅ jobs: ${written} embedded, ${jobs.length - written} unchanged or unavailable`);
    }

    if (target === 'all' || target === 'seekers') {
      // Anyone with something to match on: work skills on a published work, or
      // a parsed résumé. Users with neither have no profile to build.
      const users = await prisma.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT u.id
        FROM users u
        WHERE u.deleted_at IS NULL
          AND (
            EXISTS (
              SELECT 1 FROM work_skills ws
              JOIN posts p ON p.id = ws.post_id
              WHERE p.author_id = u.id AND p.deleted_at IS NULL AND p.status = 'published'
            )
            OR EXISTS (SELECT 1 FROM candidate_resumes cr WHERE cr.user_id = u.id)
          )`;
      console.log(`Building ${users.length} seeker profiles…`);
      let embedded = 0;
      for (const [i, u] of users.entries()) {
        const res = await index.rebuildSeekerProfile(u.id);
        if (res.embedded) embedded++;
        if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${users.length}`);
      }
      console.log(`✅ seekers: ${users.length} profiles, ${embedded} with vectors`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
