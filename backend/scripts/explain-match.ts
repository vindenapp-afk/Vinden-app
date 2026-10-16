/**
 * Prints WHY a seeker gets the job feed they get: their weighted skill profile,
 * their family distribution, and every active job scored with its component
 * breakdown. The weights in src/modules/jobs/matching/ are starting values that want
 * tuning against real data — this is how you see the effect of a change.
 *
 * Ranks the same way the feed does, EXCEPT it ignores job_preferences (which
 * are hard filters in the real feed) so you can see the full ordering rather
 * than a pre-filtered slice.
 *
 * Usage:
 *   npx ts-node scripts/explain-match.ts <email | firstName | userId>
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { scoreJob, WeightedSkill } from '../src/modules/jobs/matching/match-scoring';
import { Family } from '../src/modules/jobs/matching/skill-families';

const prisma = new PrismaClient();
const RESPONSIVE_DAYS = 7;

async function main() {
  const who = process.argv[2];
  if (!who) {
    console.error('Usage: npx ts-node scripts/explain-match.ts <email | firstName | userId>');
    process.exit(1);
  }

  // `id` is a uuid column — including a non-uuid in the OR makes Prisma throw
  // while casting, so only offer that branch when the arg could BE a uuid.
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(who);
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { primaryEmail: who },
        { firstName: who },
        { username: who },
        ...(isUuid ? [{ id: who }] : []),
      ],
    },
    select: { id: true, firstName: true, headline: true },
  });
  if (!user) throw new Error(`No user matching "${who}"`);

  const profile = await prisma.seekerMatchProfile.findUnique({ where: { userId: user.id } });
  if (!profile) {
    console.log(
      `${user.firstName} has no match profile — the feed falls back to recency.\n` +
        `Run: npx ts-node scripts/backfill-match-index.ts seekers`,
    );
    return;
  }

  const skills = profile.skills as unknown as WeightedSkill[];
  const families = new Map(
    Object.entries((profile.families as Record<string, number>) ?? {}) as [Family, number][],
  );
  const hasVector = await prisma.$queryRaw<{ ok: boolean }[]>`
    SELECT (embedding IS NOT NULL) AS ok FROM seeker_match_profiles WHERE user_id = ${user.id}::uuid`;
  const semantic = hasVector[0]?.ok ?? false;

  console.log(`\n── ${user.firstName ?? user.id} ${user.headline ? `· ${user.headline}` : ''}`);
  console.log(`   skills (${profile.skillCount}, ${profile.verifiedSkillCount} verified):`);
  for (const s of skills) {
    console.log(
      `     ${s.weight.toFixed(2)}  ${s.skill.padEnd(22)} ${s.source}${s.verified ? ' ✓verified' : ''}`,
    );
  }
  console.log(
    `   families: ${[...families.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([f, v]) => `${f} ${(v * 100).toFixed(0)}%`)
      .join(' · ')}`,
  );
  console.log(`   semantic: ${semantic ? 'yes (vector present)' : 'NO — lexical + family only'}`);

  const jobs = await prisma.job.findMany({
    where: { status: 'active', deletedAt: null, company: { deletedAt: null } },
    select: {
      id: true,
      roleTitle: true,
      postedAt: true,
      urgency: true,
      company: { select: { name: true } },
      skills: { select: { skill: true } },
      hiringContact: { select: { lastActiveAt: true } },
    },
  });

  // Cosine per job, straight from pgvector — same expression the feed uses.
  const cosines = new Map<string, number>();
  if (semantic) {
    const rows = await prisma.$queryRaw<{ job_id: string; cos: number }[]>`
      SELECT je.job_id, 1 - (je.embedding <=> smp.embedding) AS cos
      FROM job_embeddings je, seeker_match_profiles smp
      WHERE smp.user_id = ${user.id}::uuid
        AND je.embedding IS NOT NULL AND smp.embedding IS NOT NULL`;
    for (const r of rows) cosines.set(r.job_id, Number(r.cos));
  }

  const ranked = jobs
    .map((j) => ({
      job: j,
      b: scoreJob(
        {
          roleTitle: j.roleTitle,
          requiredSkills: j.skills.map((s) => s.skill),
          postedAt: j.postedAt,
          urgency: j.urgency,
          recruiterActive:
            !!j.hiringContact.lastActiveAt &&
            Date.now() - j.hiringContact.lastActiveAt.getTime() <= RESPONSIVE_DAYS * 86_400_000,
          cosine: cosines.get(j.id) ?? null,
        },
        { skills, families },
      ),
    }))
    .sort((x, y) => y.b.score - x.b.score);

  console.log(`\n── ranked feed (${ranked.length} active jobs)\n`);
  console.log('score  fam   lex   sem   role                             family    matched');
  for (const { job, b } of ranked) {
    console.log(
      `${b.score.toFixed(3)}  ${b.familyFactor.toFixed(2)}  ${b.lexical.toFixed(2)}  ` +
        `${b.semantic.toFixed(2)}  ${job.roleTitle.slice(0, 32).padEnd(32)} ` +
        `${(b.jobFamily ?? '-').padEnd(9)} ${b.matchedSkills.join(', ')}`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
