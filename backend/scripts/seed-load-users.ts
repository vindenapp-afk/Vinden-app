/**
 * Stage 10 (WS6.1) — provision the fixture the k6 load suite drives.
 *
 * Creates N onboarded users whose auth subjects are `loadtest_0 … loadtest_N-1`, so
 * a k6 VU can authenticate as `Bearer loadtest:loadtest_<n>` (requires
 * LOAD_TEST_AUTH_BYPASS=true on the isolated target API — see docs/DEVELOPMENT.md).
 * Also builds the objects the read scenarios need: a connection mesh, a pool of
 * published posts and works, and a group conversation every user is in.
 *
 * Idempotent — re-running tops up to `--users` rather than duplicating.
 *
 * Usage:
 *   npx ts-node scripts/seed-load-users.ts                 # 50 users
 *   npx ts-node scripts/seed-load-users.ts --users 200
 *   npx ts-node scripts/seed-load-users.ts --posts 2000
 *   npx ts-node scripts/seed-load-users.ts --purge         # remove the fixture
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { uuidv7 } from 'uuidv7';

const prisma = new PrismaClient();

const SUBJECT_PREFIX = 'loadtest_';
const CONVERSATION_TITLE = 'Load test room';

function parseArgs() {
  const args = process.argv.slice(2);
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length && !args[i + 1].startsWith('--')) {
      flags[args[i].slice(2)] = args[i + 1];
      i++;
    } else if (args[i].startsWith('--')) {
      flags[args[i].slice(2)] = 'true';
    }
  }
  return flags;
}

async function purge() {
  const users = await prisma.user.findMany({
    where: { authSubject: { startsWith: SUBJECT_PREFIX } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) {
    console.log('No load-test fixture found.');
    return;
  }
  // Conversations have no cascade from users, so drop them explicitly first.
  await prisma.conversation.deleteMany({ where: { title: CONVERSATION_TITLE } });
  // Everything else cascades from users (posts, connections, participants…).
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  console.log(`Purged ${ids.length} load-test users and their content.`);
}

async function main() {
  const flags = parseArgs();

  if (flags.purge) {
    await purge();
    return;
  }

  const targetUsers = Number(flags.users ?? 50);
  const targetPosts = Number(flags.posts ?? 500);

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed load-test users into a production database.');
  }

  // ---- users ------------------------------------------------------------
  const existing = await prisma.user.findMany({
    where: { authSubject: { startsWith: SUBJECT_PREFIX } },
    select: { id: true, authSubject: true },
    orderBy: { authSubject: 'asc' },
  });
  const have = new Set(existing.map((u) => u.authSubject));
  const userIds = new Map(existing.map((u) => [u.authSubject, u.id]));

  for (let i = 0; i < targetUsers; i++) {
    const authSubject = `${SUBJECT_PREFIX}${i}`;
    if (have.has(authSubject)) continue;
    const id = uuidv7();
    await prisma.user.create({
      data: {
        id,
        authSubject,
        primaryEmail: `${authSubject}@loadtest.local`,
        username: authSubject,
        firstName: 'Load',
        lastName: `Tester ${i}`,
        headline: 'Synthetic load-test account',
        accountStatus: 'active',
        isOnboardingComplete: true,
        onboardingStep: 99,
      },
    });
    userIds.set(authSubject, id);
  }
  const ids = Array.from({ length: targetUsers }, (_, i) => userIds.get(`${SUBJECT_PREFIX}${i}`)!);
  console.log(`Users: ${ids.length}`);

  // ---- connection mesh --------------------------------------------------
  // Each user connects to the next 3, so every VU has a populated
  // "from connection" signal and a non-empty connections list.
  let connections = 0;
  for (let i = 0; i < ids.length; i++) {
    for (let k = 1; k <= 3; k++) {
      const other = ids[(i + k) % ids.length];
      if (other === ids[i]) continue;
      try {
        await prisma.userConnection.create({
          data: {
            id: uuidv7(),
            userId: ids[i],
            connectionId: other,
            state: 'accepted',
            requestedBy: ids[i],
          },
        });
        connections++;
      } catch {
        // uq_connection_pair — the reverse edge already exists. Expected.
      }
    }
  }
  console.log(`Connections created: ${connections}`);

  // ---- posts + works ----------------------------------------------------
  const havePosts = await prisma.post.count({ where: { authorId: { in: ids } } });
  const toCreate = Math.max(0, targetPosts - havePosts);
  for (let i = 0; i < toCreate; i++) {
    const authorId = ids[i % ids.length];
    const isWork = i % 5 === 0;
    const postId = uuidv7();
    await prisma.post.create({
      data: {
        id: postId,
        authorId,
        postType: isWork ? 'work' : 'text',
        contentText: `Load fixture post ${havePosts + i}`,
        visibility: 'everyone',
        status: 'published',
      },
    });
    if (isWork) {
      await prisma.portfolio.create({
        data: {
          postId,
          title: `Load work ${havePosts + i}`.slice(0, 50),
          shortDescription: 'Synthetic work for load testing',
          workType: 'code',
        },
      });
      await prisma.workSkill.createMany({
        data: [
          { postId, skill: 'typescript' },
          { postId, skill: 'postgres' },
        ],
        skipDuplicates: true,
      });
    }
  }
  console.log(`Posts created: ${toCreate} (total ${havePosts + toCreate})`);

  // ---- one group conversation with everyone in it -----------------------
  let conversation = await prisma.conversation.findFirst({
    where: { title: CONVERSATION_TITLE },
    select: { id: true },
  });
  if (!conversation) {
    const id = uuidv7();
    await prisma.conversation.create({
      data: { id, type: 'group', title: CONVERSATION_TITLE, createdBy: ids[0] },
    });
    conversation = { id };
  }
  await prisma.conversationParticipant.createMany({
    data: ids.map((userId, i) => ({
      conversationId: conversation!.id,
      userId,
      role: i === 0 ? ('admin' as const) : ('member' as const),
    })),
    skipDuplicates: true,
  });

  console.log('\nLoad fixture ready. Export these for k6:');
  console.log(`  LOAD_USERS=${ids.length}`);
  console.log(`  LOAD_CONVERSATION_ID=${conversation.id}`);
  console.log('\nThe API must run with LOAD_TEST_AUTH_BYPASS=true (never in production).');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
