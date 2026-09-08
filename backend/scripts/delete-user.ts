/**
 * Hard-deletes a user and all their data from the dev DB by email, so signing
 * in again with the same Clerk account restarts onboarding (the auth guard
 * JIT-provisions a fresh pending_onboarding row on the next request).
 *
 * DB-only — the Clerk account itself is untouched.
 *
 * Most child tables cascade off users.id; this script also sweeps the raw-id
 * projection tables that have no FK (user_connections, activity_log,
 * post_author_mutes, message_hides, community invites/join-requests,
 * work_views/work_link_clicks, search_documents).
 *
 * Usage: npx ts-node scripts/delete-user.ts <email>
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: npx ts-node scripts/delete-user.ts <email>');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { primaryEmail: email }, // citext — case-insensitive at the DB level
        { identities: { some: { email: { equals: email, mode: 'insensitive' } } } },
      ],
    },
    select: { id: true, clerkId: true, primaryEmail: true, username: true },
  });

  if (!user) {
    console.error(`No user found for email: ${email}`);
    process.exit(1);
  }

  console.log(`Found user ${user.id} (clerkId=${user.clerkId}, username=${user.username})`);

  // These FKs have no ON DELETE CASCADE — a user owning either blocks the delete.
  const [companiesCreated, jobsAsContact] = await Promise.all([
    prisma.company.count({ where: { createdBy: user.id } }),
    prisma.job.count({ where: { hiringContactId: user.id } }),
  ]);
  if (companiesCreated > 0 || jobsAsContact > 0) {
    console.error(
      `Cannot delete: user is creator of ${companiesCreated} company(ies) and hiring contact ` +
        `on ${jobsAsContact} job(s). Reassign or delete those first.`,
    );
    process.exit(1);
  }

  const results = await prisma.$transaction([
    prisma.userConnection.deleteMany({
      where: { OR: [{ userId: user.id }, { connectionId: user.id }] },
    }),
    prisma.activityLog.deleteMany({ where: { userId: user.id } }),
    prisma.postAuthorMute.deleteMany({
      where: { OR: [{ muterId: user.id }, { mutedAuthorId: user.id }] },
    }),
    prisma.messageHide.deleteMany({ where: { userId: user.id } }),
    prisma.communityInvite.deleteMany({
      where: { OR: [{ inviterId: user.id }, { inviteeId: user.id }] },
    }),
    prisma.communityJoinRequest.deleteMany({ where: { userId: user.id } }),
    prisma.workView.deleteMany({ where: { viewerId: user.id } }),
    prisma.workLinkClick.deleteMany({ where: { clickerId: user.id } }),
    prisma.searchDocument.deleteMany({
      where: {
        OR: [{ entityType: 'user', entityId: user.id }, { authorId: user.id }],
      },
    }),
    // Cascades take everything else: identities, profile, posts, comments,
    // reactions, messages, memberships, notifications, media, etc.
    prisma.user.delete({ where: { id: user.id } }),
  ]);

  const swept = results.slice(0, -1).reduce((n, r) => n + (r as { count: number }).count, 0);
  console.log(`Deleted user ${user.primaryEmail} (+ ${swept} projection-table rows swept).`);
  console.log('Next sign-in with this Clerk account will restart onboarding.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
