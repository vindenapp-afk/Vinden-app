import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

import { generateId } from '../src/lib/db/id.helper';

async function seedCommunities() {
  console.log('🌱 Seeding Communities...');

  const communities = [
    {
      name: 'Student Founders',
      description:
        'A place for students building startups to share resources and find co-founders.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Freelance Hub',
      description: 'Connect with other freelancers, share gigs, and discuss rates and contracts.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Tech Professionals',
      description: 'Networking for software engineers, product managers, and designers.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'AI Builders',
      description: 'Discussions around LLMs, machine learning, and AI applications.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Design & UX',
      description: 'For UX/UI designers, researchers, and product designers.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Marketing Masters',
      description: 'Growth hacking, content strategy, and digital marketing.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Early Stage Startups',
      description: 'For founders in the pre-seed and seed stages.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Women in Tech',
      description: 'Supporting and empowering women in the technology sector.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Open Source Contributors',
      description: 'Collaborate on open source projects and share knowledge.',
      visibility: 'public',
      isRecommended: true,
    },
    {
      name: 'Indie Hackers',
      description: 'Bootstrapped founders sharing revenue milestones and building in public.',
      visibility: 'public',
      isRecommended: true,
    },
  ];

  for (const c of communities) {
    // Idempotent insert: if a community with this name doesn't exist, create it.
    // Note: Since name is not unique in schema, we findFirst first.
    const existing = await prisma.community.findFirst({ where: { name: c.name } });
    if (!existing) {
      await prisma.community.create({
        data: {
          id: generateId(),
          name: c.name,
          description: c.description,
          visibility: c.visibility as 'public' | 'private',
          isRecommended: c.isRecommended,
        },
      });
    }
  }
}

/**
 * Reference interest/topic list surfaced in onboarding + used for feed
 * personalization (matched against post_tags). There is no global `topics`
 * table in the schema (interests live per-user as UserTopic rows), so this is
 * the canonical catalog; demo users below draw their interests from it.
 */
export const TOPIC_CATALOG = [
  'AI',
  'Startups',
  'Web Development',
  'Design',
  'Product',
  'Marketing',
  'Open Source',
  'Data Science',
  'Mobile',
  'DevOps',
  'Freelancing',
  'Career',
];

// Fixed UUIDs so the demo dataset is idempotent (re-running replaces it).
const DEMO = {
  ada: '01900000-0000-7000-8000-000000000a01',
  grace: '01900000-0000-7000-8000-000000000a02',
  linus: '01900000-0000-7000-8000-000000000a03',
  postAda: '01900000-0000-7000-8000-000000000b01',
  postGrace: '01900000-0000-7000-8000-000000000b02',
  blogLinus: '01900000-0000-7000-8000-000000000b03',
  workAda: '01900000-0000-7000-8000-000000000b04',
};

async function seedDemoContent() {
  console.log('🌱 Seeding demo content (users, posts, engagement, search)...');
  const userIds = [DEMO.ada, DEMO.grace, DEMO.linus];

  // Clean slate for the demo set — FK cascades drop posts/reactions/comments.
  // user_connections and search_documents hold raw ids (no FK), so delete them
  // explicitly or a re-run trips the unique-pair / unique-doc constraints.
  await prisma.searchDocument.deleteMany({
    where: { entityId: { in: Object.values(DEMO) } },
  });
  await prisma.userConnection.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { connectionId: { in: userIds } }] },
  });
  // Companies created by the demo users survive their own seeders' teardown
  // until later in this file, but `companies.created_by` has no cascade — so a
  // RE-RUN trips companies_created_by_fkey right here, before those seeders get
  // a chance to clean up. Drop them first. `jobs → companies` is RESTRICT
  // (everything under a job cascades), so jobs must go before companies.
  const staleCompanies = await prisma.company.findMany({
    where: { createdBy: { in: userIds } },
    select: { id: true },
  });
  if (staleCompanies.length > 0) {
    const companyIds = staleCompanies.map((c) => c.id);
    await prisma.job.deleteMany({ where: { companyId: { in: companyIds } } });
    await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
  }
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });

  await prisma.user.createMany({
    data: [
      demoUser(DEMO.ada, 'ada', 'Ada', 'Lovelace', 'Founder @ Hatch · building the network'),
      demoUser(
        DEMO.grace,
        'grace',
        'Grace',
        'Hopper',
        'Engineer · compilers & distributed systems',
      ),
      demoUser(DEMO.linus, 'linus', 'Linus', 'Torvalds', 'Open source maintainer'),
    ],
  });

  await prisma.userTopic.createMany({
    data: [
      { userId: DEMO.ada, topicName: 'AI' },
      { userId: DEMO.ada, topicName: 'Startups' },
      { userId: DEMO.grace, topicName: 'Web Development' },
      { userId: DEMO.grace, topicName: 'Open Source' },
      { userId: DEMO.linus, topicName: 'Open Source' },
    ],
  });

  // Reciprocal accepted connections: Ada<->Grace, Ada<->Linus.
  await prisma.userConnection.createMany({
    data: [
      {
        id: generateId(),
        userId: DEMO.ada,
        connectionId: DEMO.grace,
        state: 'accepted',
        requestedBy: DEMO.ada,
      },
      {
        id: generateId(),
        userId: DEMO.ada,
        connectionId: DEMO.linus,
        state: 'accepted',
        requestedBy: DEMO.linus,
      },
    ],
  });

  // A text post (Ada), a text post (Grace), a blog (Linus), a portfolio (Ada).
  await prisma.post.create({
    data: {
      id: DEMO.postAda,
      authorId: DEMO.ada,
      postType: 'text',
      contentText:
        'Kicking off Hatch — a network for builders. Who else is shipping this week? #AI #Startups',
      visibility: 'everyone',
      status: 'published',
      likeCount: 1,
      commentCount: 1,
      tags: { create: [{ tag: 'AI' }, { tag: 'Startups' }] },
    },
  });
  await prisma.post.create({
    data: {
      id: DEMO.postGrace,
      authorId: DEMO.grace,
      postType: 'text',
      contentText:
        'Just landed a tricky fix in the scheduler. Determinism beats cleverness every time.',
      visibility: 'connections',
      status: 'published',
    },
  });
  await prisma.post.create({
    data: {
      id: DEMO.blogLinus,
      authorId: DEMO.linus,
      postType: 'article',
      visibility: 'everyone',
      status: 'published',
      blog: {
        create: {
          title: 'On Maintainer Burnout',
          description: 'Sustainable open source is a people problem, not a code problem.',
          contentMd: '# On Maintainer Burnout\n\nSustainable **open source** is a people problem.',
        },
      },
    },
  });
  await prisma.post.create({
    data: {
      id: DEMO.workAda,
      authorId: DEMO.ada,
      postType: 'work',
      visibility: 'everyone',
      status: 'published',
      portfolio: {
        create: {
          title: 'Hatch MVP',
          shortDescription: 'Mobile-first professional network',
          workType: 'code',
          selfProject: true,
          visibility: 'everyone',
          blocks: {
            create: [
              { id: generateId(), ordinal: 0, blockType: 'heading', contentText: 'Hatch MVP' },
              {
                id: generateId(),
                ordinal: 1,
                blockType: 'paragraph',
                contentText: 'A network for builders.',
              },
            ],
          },
        },
      },
    },
  });

  // Engagement on Ada's post: Grace reacts + comments.
  await prisma.reaction.create({
    data: { id: generateId(), postId: DEMO.postAda, userId: DEMO.grace, reactionType: 'celebrate' },
  });
  await prisma.comment.create({
    data: {
      id: generateId(),
      postId: DEMO.postAda,
      authorId: DEMO.grace,
      contentText: 'Love this. Count me in!',
    },
  });

  // Search projection rows so local search has hits without waiting on the worker.
  await prisma.searchDocument.createMany({
    data: [
      searchDoc(
        'post',
        DEMO.postAda,
        null,
        'Kicking off Hatch — a network for builders #AI #Startups',
        DEMO.ada,
        'everyone',
      ),
      searchDoc(
        'blog',
        DEMO.blogLinus,
        'On Maintainer Burnout',
        'Sustainable open source is a people problem',
        DEMO.linus,
        'everyone',
      ),
      searchDoc(
        'portfolio',
        DEMO.workAda,
        'Hatch MVP',
        'Mobile-first professional network',
        DEMO.ada,
        'everyone',
      ),
      searchDoc('user', DEMO.ada, 'Ada Lovelace', 'ada Founder @ Hatch', null, null),
      searchDoc('user', DEMO.grace, 'Grace Hopper', 'grace Engineer', null, null),
      searchDoc('user', DEMO.linus, 'Linus Torvalds', 'linus Open source maintainer', null, null),
    ],
  });
}

function demoUser(
  id: string,
  username: string,
  firstName: string,
  lastName: string,
  headline: string,
) {
  return {
    id,
    authSubject: `demo_${username}`,
    primaryEmail: `${username}@hatch.demo`,
    username,
    firstName,
    lastName,
    headline,
    accountStatus: 'active' as const,
    isOnboardingComplete: true,
    onboardingStep: 5,
  };
}

function searchDoc(
  entityType: string,
  entityId: string,
  title: string | null,
  body: string | null,
  authorId: string | null,
  visibility: string | null,
) {
  return { id: generateId(), entityType, entityId, title, body, authorId, visibility };
}

// Stage 4: demo messaging graph over the seeded users (Ada/Grace/Linus).
const CONV = {
  dm: '01900000-0000-7000-8000-0000000c0001',
  group: '01900000-0000-7000-8000-0000000c0002',
  community: '01900000-0000-7000-8000-0000000c0003',
};
const CHAT_MEDIA = '01900000-0000-7000-8000-00000000d001';

async function seedMessaging() {
  console.log('🌱 Seeding demo messaging (DM, group, community)...');

  // Idempotent: wipe the fixed conversations (cascades participants + messages).
  await prisma.conversation.deleteMany({ where: { id: { in: Object.values(CONV) } } });

  // A ready chat_image owned by Ada, for the DM image message.
  await prisma.mediaAsset.upsert({
    where: { id: CHAT_MEDIA },
    create: {
      id: CHAT_MEDIA,
      ownerUserId: DEMO.ada,
      kind: 'chat_image',
      storageKey: `chat_image/${DEMO.ada}/${CHAT_MEDIA}.jpg`,
      cdnUrl: `https://cdn.hatch.demo/chat_image/${CHAT_MEDIA}.jpg`,
      contentType: 'image/jpeg',
      byteSize: 123456,
      status: 'ready',
      width: 800,
      height: 600,
    },
    update: { status: 'ready' },
  });

  // ---- 1:1 DM: Ada <-> Grace (reply + read pointers) ----
  const dmDirectKey = [DEMO.ada, DEMO.grace].sort().join(':');
  await prisma.conversation.create({
    data: { id: CONV.dm, type: 'direct', directKey: dmDirectKey, createdBy: DEMO.ada },
  });
  const dm1 = generateId();
  const dm2 = generateId();
  const dm3 = generateId();
  await prisma.message.createMany({
    data: [
      {
        id: dm1,
        conversationId: CONV.dm,
        senderId: DEMO.ada,
        contentType: 'text',
        contentBody: 'Hey Grace! Are you coming to the hackathon?',
      },
      {
        id: dm2,
        conversationId: CONV.dm,
        senderId: DEMO.grace,
        contentType: 'text',
        contentBody: 'Absolutely — count me in.',
        replyToMessageId: dm1,
      },
      {
        id: dm3,
        conversationId: CONV.dm,
        senderId: DEMO.ada,
        contentType: 'image',
        contentBody: 'Here is the venue map',
        attachmentMediaId: CHAT_MEDIA,
      },
    ],
  });
  await prisma.conversation.update({
    where: { id: CONV.dm },
    data: { lastMessageId: dm3, lastMessageAt: new Date() },
  });
  await prisma.conversationParticipant.createMany({
    data: [
      {
        conversationId: CONV.dm,
        userId: DEMO.ada,
        lastReadMessageId: dm3,
        lastDeliveredMessageId: dm3,
      },
      {
        conversationId: CONV.dm,
        userId: DEMO.grace,
        lastReadMessageId: dm1,
        lastDeliveredMessageId: dm3,
      },
    ],
  });

  // ---- Group: Ada (admin) + Grace (pinned) + Linus; incl. an everyone-delete tombstone ----
  await prisma.conversation.create({
    data: { id: CONV.group, type: 'group', title: 'Hackathon Team', createdBy: DEMO.ada },
  });
  const g1 = generateId();
  const g2 = generateId();
  const g3 = generateId();
  await prisma.message.createMany({
    data: [
      {
        id: g1,
        conversationId: CONV.group,
        senderId: DEMO.ada,
        contentType: 'text',
        contentBody: 'Welcome to the team channel!',
      },
      {
        id: g2,
        conversationId: CONV.group,
        senderId: DEMO.linus,
        contentType: 'text',
        contentBody: 'Repo is up, link incoming.',
      },
      // deleted-for-everyone tombstone
      {
        id: g3,
        conversationId: CONV.group,
        senderId: DEMO.grace,
        contentType: 'text',
        contentBody: null,
        deletedAt: new Date(),
        deletedScope: 'everyone',
      },
    ],
  });
  await prisma.conversation.update({
    where: { id: CONV.group },
    data: { lastMessageId: g2, lastMessageAt: new Date() },
  });
  await prisma.conversationParticipant.createMany({
    data: [
      { conversationId: CONV.group, userId: DEMO.ada, role: 'admin' },
      { conversationId: CONV.group, userId: DEMO.grace, isPinned: true },
      { conversationId: CONV.group, userId: DEMO.linus },
    ],
  });

  // ---- Community chat: on a seeded community, with a link-preview message ----
  const community = await prisma.community.findFirst({ where: { name: 'Student Founders' } });
  if (community) {
    // Ada must be an active member for the community chat to be reachable.
    await prisma.communityMember.upsert({
      where: { communityId_userId: { communityId: community.id, userId: DEMO.ada } },
      create: { communityId: community.id, userId: DEMO.ada, role: 'admin', status: 'active' },
      update: { status: 'active' },
    });
    await prisma.conversation.create({
      data: {
        id: CONV.community,
        type: 'community',
        communityId: community.id,
        title: community.name,
        createdBy: DEMO.ada,
      },
    });
    const c1 = generateId();
    await prisma.message.create({
      data: {
        id: c1,
        conversationId: CONV.community,
        senderId: DEMO.ada,
        contentType: 'text',
        contentBody: 'Great read on early-stage fundraising: https://example.com/fundraising',
        linkPreview: {
          url: 'https://example.com/fundraising',
          title: 'Fundraising 101',
          description: 'A practical guide to raising your first round.',
          siteName: 'Example',
        },
      },
    });
    await prisma.conversation.update({
      where: { id: CONV.community },
      data: { lastMessageId: c1, lastMessageAt: new Date() },
    });
    await prisma.conversationParticipant.create({
      data: { conversationId: CONV.community, userId: DEMO.ada },
    });
  }
}

/**
 * Stage 5 demo: fleshes out "Student Founders" as a full public community
 * (admin/moderator/analyst trio + tags + guidelines) and adds a private
 * community with a pending join request, a pending invite, and analytics rows.
 * Idempotent.
 */
async function seedStage5Communities() {
  console.log('🌱 Seeding Stage 5 communities (roles, private, invites, analytics)...');

  const studentFounders = await prisma.community.findFirst({
    where: { name: 'Student Founders' },
  });
  if (studentFounders) {
    // Role trio: ada already an admin (messaging seed); grace → moderator, linus → analyst.
    for (const [userId, role] of [
      [DEMO.ada, 'admin'],
      [DEMO.grace, 'moderator'],
      [DEMO.linus, 'analyst'],
    ] as const) {
      await prisma.communityMember.upsert({
        where: { communityId_userId: { communityId: studentFounders.id, userId } },
        create: { communityId: studentFounders.id, userId, role, status: 'active' },
        update: { role, status: 'active' },
      });
    }
    await prisma.community.update({
      where: { id: studentFounders.id },
      data: {
        description: 'Where student founders build in public.',
        postingAccess: 'everyone',
        memberCount: 3,
      },
    });
    // Tags + guidelines (atomic rewrite pattern).
    await prisma.communityTag.deleteMany({ where: { communityId: studentFounders.id } });
    await prisma.communityTag.createMany({
      data: [
        { communityId: studentFounders.id, tag: 'startups' },
        { communityId: studentFounders.id, tag: 'students' },
      ],
      skipDuplicates: true,
    });
    await prisma.communityGuideline.deleteMany({ where: { communityId: studentFounders.id } });
    await prisma.communityGuideline.createMany({
      data: [
        { communityId: studentFounders.id, ordinal: 0, text: 'Be respectful.' },
        { communityId: studentFounders.id, ordinal: 1, text: 'No spam or self-promotion.' },
      ],
    });

    // A few analytics rollup rows for the analyst panel demo.
    const today = new Date();
    for (let d = 0; d < 3; d++) {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() - d);
      const dateStr = date.toISOString().slice(0, 10);
      await prisma.communityAnalyticsDaily.upsert({
        where: { communityId_date: { communityId: studentFounders.id, date: new Date(dateStr) } },
        create: {
          communityId: studentFounders.id,
          date: new Date(dateStr),
          membersJoined: 3 - d,
          postsCreated: 2,
          reactions: 5,
          comments: 3,
          memberCountSnapshot: 3,
          hourlyActivity: { '9': 2, '14': 4, '20': 1 },
        },
        update: {},
      });
    }
  }

  // A private community with a pending join request + a pending invite.
  const PRIVATE_ID = '01900000-0000-7000-8000-0000000c0009';
  await prisma.community.upsert({
    where: { id: PRIVATE_ID },
    create: {
      id: PRIVATE_ID,
      name: 'YC W26 Batch',
      description: 'Private space for the W26 cohort.',
      visibility: 'private',
      postingAccess: 'approved',
      createdBy: DEMO.ada,
      memberCount: 1,
    },
    update: {},
  });
  await prisma.communityMember.upsert({
    where: { communityId_userId: { communityId: PRIVATE_ID, userId: DEMO.ada } },
    create: { communityId: PRIVATE_ID, userId: DEMO.ada, role: 'admin', status: 'active' },
    update: {},
  });
  // grace has a pending request; linus has a pending invite.
  const existingReq = await prisma.communityJoinRequest.findFirst({
    where: { communityId: PRIVATE_ID, userId: DEMO.grace, status: 'pending' },
  });
  if (!existingReq) {
    await prisma.communityJoinRequest.create({
      data: { id: generateId(), communityId: PRIVATE_ID, userId: DEMO.grace, status: 'pending' },
    });
  }
  const existingInvite = await prisma.communityInvite.findFirst({
    where: { communityId: PRIVATE_ID, inviteeId: DEMO.linus, status: 'pending' },
  });
  if (!existingInvite) {
    await prisma.communityInvite.create({
      data: {
        id: generateId(),
        communityId: PRIVATE_ID,
        inviterId: DEMO.ada,
        inviteeId: DEMO.linus,
        status: 'pending',
      },
    });
  }
}

// Fixed UUIDs so the demo event set is idempotent (re-running replaces it).
const EV = {
  workshop: '01900000-0000-7000-8000-0000000e0001',
  ama: '01900000-0000-7000-8000-0000000e0002',
  past: '01900000-0000-7000-8000-0000000e0003',
  full: '01900000-0000-7000-8000-0000000e0004',
  cancelled: '01900000-0000-7000-8000-0000000e0005',
  draft: '01900000-0000-7000-8000-0000000e0006',
  sfMega: '01900000-0000-7000-8000-0000000e0007',
  ycMega: '01900000-0000-7000-8000-0000000e0008',
};
const EV_CARD = {
  workshop: '01900000-0000-7000-8000-0000000f0001',
  ama: '01900000-0000-7000-8000-0000000f0002',
  past: '01900000-0000-7000-8000-0000000f0003',
  full: '01900000-0000-7000-8000-0000000f0004',
  cancelled: '01900000-0000-7000-8000-0000000f0005',
  sfMega: '01900000-0000-7000-8000-0000000f0007',
  ycMega: '01900000-0000-7000-8000-0000000f0008',
};

/**
 * Stage 6 demo: standalone events across every lifecycle state plus community
 * events (public + private visibility demo), attendees/saves, and one pending
 * event report in Student Founders for the moderator-panel demo. Idempotent.
 */
async function seedStage6Events() {
  console.log('🌱 Seeding Stage 6 demo events...');
  const hrs = (n: number) => n * 60 * 60 * 1000;
  const days = (n: number) => n * 24 * hrs(1);
  const now = Date.now();

  const studentFounders = await prisma.community.findFirst({
    where: { name: 'Student Founders' },
    select: { id: true },
  });
  const ycBatch = await prisma.community.findFirst({
    where: { name: 'YC W26 Batch' },
    select: { id: true },
  });

  // Clean slate — event cascade drops speakers/guidelines/tags/attendees/saves;
  // search docs + card posts hold no FK back to events, so drop them explicitly.
  await prisma.searchDocument.deleteMany({ where: { entityId: { in: Object.values(EV) } } });
  await prisma.event.deleteMany({ where: { id: { in: Object.values(EV) } } });
  await prisma.post.deleteMany({ where: { id: { in: Object.values(EV_CARD) } } });

  const createCard = async (postId: string, authorId: string, communityId: string | null) => {
    await prisma.post.create({
      data: {
        id: postId,
        authorId,
        postType: 'event',
        visibility: 'everyone',
        communityId,
        status: 'published',
      },
    });
  };

  // 1) Upcoming workshop — capacity 50, speakers, guidelines, tags, poster.
  await createCard(EV_CARD.workshop, DEMO.ada, null);
  await prisma.event.create({
    data: {
      id: EV.workshop,
      creatorId: DEMO.ada,
      postId: EV_CARD.workshop,
      title: 'Intro to Systems Design',
      description: 'A hands-on workshop covering scalable backend patterns.',
      startAt: new Date(now + days(7)),
      endAt: new Date(now + days(7) + hrs(2)),
      timezone: 'Asia/Kolkata',
      venue: 'Bangalore Tech Park, Hall A',
      category: 'technology',
      eventType: 'workshop',
      capacity: 50,
      attendeeCount: 1,
      status: 'upcoming',
      speakers: {
        create: [
          {
            ordinal: 0,
            name: 'Ada Lovelace',
            company: 'Hatch',
            designation: 'Principal Engineer',
            intro: 'Systems design veteran',
          },
        ],
      },
      guidelines: { create: [{ ordinal: 0, text: 'Bring a laptop' }] },
      tags: { create: [{ tag: 'systems' }, { tag: 'backend' }] },
    },
  });

  // 2) Live AMA — unlimited capacity, currently running.
  await createCard(EV_CARD.ama, DEMO.grace, null);
  await prisma.event.create({
    data: {
      id: EV.ama,
      creatorId: DEMO.grace,
      postId: EV_CARD.ama,
      title: 'AMA: Building in Public',
      startAt: new Date(now - hrs(0.5)),
      endAt: new Date(now + hrs(0.5)),
      timezone: 'Asia/Kolkata',
      meetingUrl: 'https://meet.hatch.app/ama-grace',
      category: 'business',
      eventType: 'ama',
      attendeeCount: 1,
      status: 'live',
    },
  });

  // 3) Past event.
  await createCard(EV_CARD.past, DEMO.linus, null);
  await prisma.event.create({
    data: {
      id: EV.past,
      creatorId: DEMO.linus,
      postId: EV_CARD.past,
      title: 'Retro: Q2 Launch',
      startAt: new Date(now - days(2)),
      endAt: new Date(now - days(2) + hrs(2)),
      timezone: 'Asia/Kolkata',
      venue: 'Online',
      category: 'career',
      eventType: 'career',
      status: 'past',
    },
  });

  // 4) Full event — capacity 2, 2 attendees (RSVP-disabled demo).
  await createCard(EV_CARD.full, DEMO.ada, null);
  await prisma.event.create({
    data: {
      id: EV.full,
      creatorId: DEMO.ada,
      postId: EV_CARD.full,
      title: 'Founder Dinner (Small Group)',
      startAt: new Date(now + days(3)),
      endAt: new Date(now + days(3) + hrs(3)),
      timezone: 'Asia/Kolkata',
      venue: 'Private Venue',
      category: 'networking',
      eventType: 'other',
      capacity: 2,
      attendeeCount: 2,
      status: 'upcoming',
    },
  });

  // 5) Cancelled event (card stays, renders "Cancelled").
  await createCard(EV_CARD.cancelled, DEMO.grace, null);
  await prisma.event.create({
    data: {
      id: EV.cancelled,
      creatorId: DEMO.grace,
      postId: EV_CARD.cancelled,
      title: 'Design Jam (Cancelled)',
      startAt: new Date(now + days(5)),
      endAt: new Date(now + days(5) + hrs(2)),
      timezone: 'Asia/Kolkata',
      venue: 'Studio 3',
      category: 'design',
      eventType: 'workshop',
      status: 'cancelled',
      cancelledAt: new Date(),
    },
  });

  // 6) Draft — no card, visible only to the creator.
  await prisma.event.create({
    data: {
      id: EV.draft,
      creatorId: DEMO.ada,
      title: 'Unpublished Idea',
      startAt: new Date(now + days(10)),
      endAt: new Date(now + days(10) + hrs(2)),
      timezone: 'Asia/Kolkata',
      meetingUrl: 'https://meet.hatch.app/draft',
      category: 'education',
      eventType: 'cohort',
      status: 'draft',
    },
  });

  // 7) Community mega-events (public + private visibility demo).
  if (studentFounders) {
    await createCard(EV_CARD.sfMega, DEMO.ada, studentFounders.id);
    await prisma.event.create({
      data: {
        id: EV.sfMega,
        creatorId: DEMO.ada,
        communityId: studentFounders.id,
        postId: EV_CARD.sfMega,
        title: 'Student Founders Summit',
        description: 'The flagship annual gathering.',
        startAt: new Date(now + days(14)),
        endAt: new Date(now + days(14) + hrs(6)),
        timezone: 'Asia/Kolkata',
        venue: 'Convention Center',
        category: 'business',
        eventType: 'mega_event',
        attendeeCount: 1,
        status: 'upcoming',
      },
    });
  }
  if (ycBatch) {
    await createCard(EV_CARD.ycMega, DEMO.ada, ycBatch.id);
    await prisma.event.create({
      data: {
        id: EV.ycMega,
        creatorId: DEMO.ada,
        communityId: ycBatch.id,
        postId: EV_CARD.ycMega,
        title: 'W26 Demo Day',
        startAt: new Date(now + days(20)),
        endAt: new Date(now + days(20) + hrs(4)),
        timezone: 'Asia/Kolkata',
        venue: 'YC HQ',
        category: 'business',
        eventType: 'mega_event',
        status: 'upcoming',
      },
    });
  }

  // Attendees + saves spread across seeded users.
  await prisma.eventAttendee.createMany({
    data: [
      { eventId: EV.workshop, userId: DEMO.grace, state: 'attending' },
      { eventId: EV.ama, userId: DEMO.linus, state: 'attending' },
      { eventId: EV.full, userId: DEMO.grace, state: 'attending' },
      { eventId: EV.full, userId: DEMO.linus, state: 'attending' },
      ...(studentFounders
        ? [{ eventId: EV.sfMega, userId: DEMO.grace, state: 'attending' as const }]
        : []),
    ],
    skipDuplicates: true,
  });
  await prisma.eventSave.createMany({
    data: [
      { eventId: EV.workshop, userId: DEMO.linus },
      ...(studentFounders ? [{ eventId: EV.sfMega, userId: DEMO.linus }] : []),
    ],
    skipDuplicates: true,
  });

  // Index the published, non-draft events into search.
  await prisma.searchDocument.createMany({
    data: [
      {
        id: generateId(),
        entityType: 'event',
        entityId: EV.workshop,
        title: 'Intro to Systems Design',
        body: 'scalable backend patterns systems backend',
        authorId: DEMO.ada,
      },
      {
        id: generateId(),
        entityType: 'event',
        entityId: EV.ama,
        title: 'AMA: Building in Public',
        body: 'building in public',
        authorId: DEMO.grace,
      },
      ...(studentFounders
        ? [
            {
              id: generateId(),
              entityType: 'event',
              entityId: EV.sfMega,
              title: 'Student Founders Summit',
              body: 'flagship annual gathering',
              authorId: DEMO.ada,
            },
          ]
        : []),
    ],
    skipDuplicates: true,
  });

  // One pending event report in Student Founders (moderator-panel demo).
  if (studentFounders) {
    const existing = await prisma.report.findFirst({
      where: { entityType: 'event', entityId: EV.sfMega, reporterId: DEMO.grace },
    });
    if (!existing) {
      await prisma.report.create({
        data: {
          id: generateId(),
          reporterId: DEMO.grace,
          entityType: 'event',
          entityId: EV.sfMega,
          communityId: studentFounders.id,
          reason: 'spam',
          status: 'pending',
        },
      });
    }
  }
}

// ---- Stage 7: Jobs & ATS demo data (the §C4 hiring-loop seed) ----

const CO = {
  demoLabs: '01900000-0000-7000-8000-0000000007c1',
  sunset: '01900000-0000-7000-8000-0000000007c2', // soft-deleted (hidden-jobs demo)
};
const JOB = {
  backend: '01900000-0000-7000-8000-0000000007f1',
  internship: '01900000-0000-7000-8000-0000000007f2',
  onsite: '01900000-0000-7000-8000-0000000007f3',
  cofounder: '01900000-0000-7000-8000-0000000007f4',
  expired: '01900000-0000-7000-8000-0000000007f5',
  closed: '01900000-0000-7000-8000-0000000007f6',
  draft: '01900000-0000-7000-8000-0000000007f7',
  ghost: '01900000-0000-7000-8000-0000000007f8', // under the deleted company
};
const LOGO_MEDIA = '01900000-0000-7000-8000-0000000007d1';

async function seedStage7Jobs() {
  console.log('🌱 Seeding Stage 7 jobs & ATS...');
  const { scoreApplication } = await import('../src/lib/ats/scoring');

  const days = (n: number) => new Date(Date.now() - n * 86400_000);

  // Idempotent teardown (children cascade on job/company delete).
  await prisma.jobApplication.deleteMany({ where: { jobId: { in: Object.values(JOB) } } });
  await prisma.job.deleteMany({ where: { id: { in: Object.values(JOB) } } });
  await prisma.company.deleteMany({ where: { id: { in: Object.values(CO) } } });
  await prisma.candidateResume.deleteMany({
    where: { userId: { in: [DEMO.ada, DEMO.grace, DEMO.linus] } },
  });
  await prisma.jobPreference.deleteMany({
    where: { userId: { in: [DEMO.ada, DEMO.grace, DEMO.linus] } },
  });
  await prisma.report.deleteMany({
    where: { entityType: 'job', entityId: { in: Object.values(JOB) } },
  });

  // Recruiter activity for the signals demo.
  await prisma.user.update({ where: { id: DEMO.ada }, data: { lastActiveAt: new Date() } });
  await prisma.user.update({ where: { id: DEMO.linus }, data: { lastActiveAt: days(40) } });

  // Company logo media (spec job-card chrome).
  await prisma.mediaAsset.upsert({
    where: { id: LOGO_MEDIA },
    update: {},
    create: {
      id: LOGO_MEDIA,
      ownerUserId: DEMO.ada,
      kind: 'company_logo',
      storageKey: 'seed/demo-labs-logo.png',
      contentType: 'image/png',
      byteSize: 2048,
      status: 'ready',
    },
  });

  await prisma.company.createMany({
    data: [
      {
        id: CO.demoLabs,
        name: 'Hatch Demo Labs',
        logoMediaId: LOGO_MEDIA,
        tagline: 'Building the professional graph',
        industryTags: ['AI', 'SaaS'],
        createdBy: DEMO.ada,
      },
      {
        id: CO.sunset,
        name: 'Sunset Ventures',
        tagline: 'Gone dark',
        industryTags: ['Fintech'],
        createdBy: DEMO.ada,
        deletedAt: days(3),
      },
    ],
  });

  type JobSeed = {
    id: string;
    companyId: string;
    roleTitle: string;
    employmentType: any;
    workMode: any;
    salaryMin?: number;
    salaryMax?: number;
    urgency?: any;
    status: any;
    hiringContactId: string;
    postedAt: Date | null;
    description?: string;
    skills: string[];
    locations?: string[];
  };

  const jobs: JobSeed[] = [
    {
      id: JOB.backend,
      companyId: CO.demoLabs,
      roleTitle: 'Backend Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2000000,
      salaryMax: 3000000,
      urgency: 'hiring_urgently',
      status: 'active',
      hiringContactId: DEMO.ada,
      postedAt: days(2),
      description:
        'Own the services behind the professional graph — feed fan-out, the notification pipeline, and the read models that keep both fast. Python and Postgres today, with Redis doing more work than is strictly polite. You will be on call for what you ship and have the authority to say no to a design you would not want to page on.',
      skills: ['python', 'redis', 'postgresql', 'kubernetes', 'system design'],
    },
    {
      id: JOB.internship,
      companyId: CO.demoLabs,
      roleTitle: 'Frontend Intern',
      employmentType: 'internship',
      workMode: 'hybrid',
      status: 'active',
      hiringContactId: DEMO.ada,
      postedAt: days(5),
      description:
        'Six-month paid internship on the web client. You will ship real screens in your first two weeks, pair with a senior engineer weekly, and own a small feature end to end by the end of it. We convert interns to full-time offers wherever we can.',
      skills: ['react', 'typescript', 'css', 'git'],
      locations: ['Bengaluru'],
    },
    {
      id: JOB.onsite,
      companyId: CO.demoLabs,
      roleTitle: 'Data Contractor',
      employmentType: 'contract',
      workMode: 'onsite',
      salaryMin: 1200000,
      salaryMax: 1800000,
      status: 'active',
      hiringContactId: DEMO.linus, // stale last_active — non-responsive demo
      postedAt: days(10),
      description:
        'Three-month contract to clean up and consolidate our analytics warehouse. Expect messy source data, competing definitions of the same metric, and a mandate to write down which one wins. Deliverable is a documented model the in-house team can maintain.',
      skills: ['python', 'pandas', 'sql', 'data modeling'],
      locations: ['Mumbai'],
    },
    {
      id: JOB.cofounder,
      companyId: CO.demoLabs,
      roleTitle: 'Technical Co-Founder',
      employmentType: 'co_founder',
      workMode: 'remote',
      status: 'active',
      hiringContactId: DEMO.ada,
      postedAt: days(1),
      description:
        'Equity-first co-founder role for someone who wants to own the technical direction outright, not implement another founder’s. There is a product, early users, and no CTO. Bring a strong opinion about what to throw away.',
      skills: ['leadership', 'typescript', 'system design', 'product strategy'],
    },
    {
      id: JOB.expired,
      companyId: CO.demoLabs,
      roleTitle: 'Legacy Role',
      employmentType: 'full_time',
      workMode: 'remote',
      status: 'active',
      hiringContactId: DEMO.ada,
      postedAt: days(100), // >90d expired warning
      description:
        'Maintenance and gradual strangling of a Java monolith that still runs billing. Mostly measured, deliberate refactoring rather than greenfield work — satisfying if that is your idea of a good time.',
      skills: ['java', 'spring', 'sql'],
    },
    {
      id: JOB.closed,
      companyId: CO.demoLabs,
      roleTitle: 'Closed Position',
      employmentType: 'full_time',
      workMode: 'remote',
      status: 'closed',
      hiringContactId: DEMO.ada,
      postedAt: days(20),
      skills: ['go'],
    },
    {
      id: JOB.draft,
      companyId: CO.demoLabs,
      roleTitle: 'Draft Role',
      employmentType: 'full_time',
      workMode: 'remote',
      status: 'draft',
      hiringContactId: DEMO.ada,
      postedAt: null,
      skills: ['rust'],
    },
    {
      id: JOB.ghost,
      companyId: CO.sunset, // deleted company → never surfaces
      roleTitle: 'Ghost Role',
      employmentType: 'full_time',
      workMode: 'remote',
      status: 'active',
      hiringContactId: DEMO.ada,
      postedAt: days(4),
      skills: ['python'],
    },
  ];

  for (const j of jobs) {
    await prisma.job.create({
      data: {
        id: j.id,
        companyId: j.companyId,
        roleTitle: j.roleTitle,
        employmentType: j.employmentType,
        workMode: j.workMode,
        salaryMin: j.salaryMin ?? null,
        salaryMax: j.salaryMax ?? null,
        urgency: j.urgency ?? 'none',
        status: j.status,
        description: j.description ?? null,
        hiringContactId: j.hiringContactId,
        postedAt: j.postedAt,
      },
    });
    await prisma.jobSkillRequired.createMany({
      data: j.skills.map((skill) => ({ jobId: j.id, skill })),
    });
    if (j.locations?.length) {
      await prisma.jobLocation.createMany({
        data: j.locations.map((location) => ({ jobId: j.id, location })),
      });
    }
  }

  // Candidate résumés (fixture keywords — seed NEVER calls Groq).
  await prisma.candidateResume.createMany({
    data: [
      {
        userId: DEMO.grace,
        resumeMediaId: LOGO_MEDIA,
        status: 'ready',
        keywords: ['python', 'redis', 'postgresql', 'kubernetes'],
        parsedAt: days(1),
      },
      {
        userId: DEMO.linus,
        resumeMediaId: LOGO_MEDIA,
        status: 'ready',
        keywords: ['react', 'typescript', 'graphql'],
        parsedAt: days(1),
      },
      {
        userId: DEMO.ada,
        resumeMediaId: LOGO_MEDIA,
        status: 'failed',
        keywords: [],
        failureReason: 'no_extractable_text',
      },
    ],
  });

  // Scored applications (scored at seed time so demo matches worker output).
  const applicants: {
    userId: string;
    jobId: string;
    keywords: string[];
    headline: string | null;
  }[] = [
    {
      userId: DEMO.grace,
      jobId: JOB.backend,
      keywords: ['python', 'redis', 'postgresql', 'kubernetes'],
      headline: 'Backend Engineer',
    },
    {
      userId: DEMO.linus,
      jobId: JOB.internship,
      keywords: ['react', 'typescript', 'graphql'],
      headline: 'Frontend Developer',
    },
  ];
  for (const a of applicants) {
    const job = jobs.find((j) => j.id === a.jobId)!;
    // Stage 8: scorer v1 — five columns, matching worker output (§WS6.3).
    const scores = scoreApplication(
      { requiredSkills: job.skills, roleTitle: job.roleTitle },
      {
        skills: [],
        resumeKeywords: a.keywords,
        headline: a.headline,
        roleProfiles: [],
        portfolios: [],
        hasAvatar: false,
        hasResume: true,
        experienceCount: 0,
        educationCount: 0,
        socialLinkCount: 0,
      },
    );
    const applicationId = generateId();
    await prisma.jobApplication.create({
      data: {
        id: applicationId,
        jobId: a.jobId,
        applicantId: a.userId,
        resumeMediaId: LOGO_MEDIA,
        status: 'applied',
        matchScore: scores.matchScore,
        skillMatchScore: scores.skillMatchScore,
        portfolioRelevanceScore: scores.portfolioRelevanceScore,
        experienceLevelScore: scores.experienceLevelScore,
        profileCompletenessScore: scores.profileCompletenessScore,
      },
    });
    void applicationId;
  }

  // Saves + a hide (feed-exclusion demo) + a preferences row for the primary user.
  await prisma.jobSave.createMany({
    data: [
      { jobId: JOB.backend, userId: DEMO.grace },
      { jobId: JOB.cofounder, userId: DEMO.linus },
    ],
    skipDuplicates: true,
  });
  await prisma.jobHide.createMany({
    data: [{ jobId: JOB.expired, userId: DEMO.grace }],
    skipDuplicates: true,
  });
  await prisma.jobPreference.create({
    data: {
      userId: DEMO.grace,
      role: 'Engineer',
      workModes: ['remote', 'hybrid'],
      jobTypes: ['full_time', 'co_founder'],
      skills: ['python'],
      salaryMin: 1500000,
      salaryMax: 3500000,
    },
  });

  // One pending job report.
  await prisma.report.create({
    data: {
      id: generateId(),
      reporterId: DEMO.linus,
      entityType: 'job',
      entityId: JOB.onsite,
      communityId: null,
      reason: 'misleading',
      status: 'pending',
    },
  });
}

// ---- Stage 8: Company & Recruiter Panel ----

const CO8 = {
  nimbus: '01900000-0000-7000-8000-0000000008c1',
};
const MEDIA8 = {
  banner: '01900000-0000-7000-8000-0000000008d1',
  culture1: '01900000-0000-7000-8000-0000000008d2',
  culture2: '01900000-0000-7000-8000-0000000008d3',
};
const JOB8 = {
  paused: '01900000-0000-7000-8000-0000000008f1',
};
const EVT8 = {
  companyEvent: '01900000-0000-7000-8000-0000000008e1',
};
const POST8 = {
  shareFeed: '01900000-0000-7000-8000-0000000008b1',
};

async function seedStage8Company() {
  console.log('🌱 Seeding Stage 8 company & recruiter panel...');
  const days = (n: number) => new Date(Date.now() - n * 86400_000);
  const inDays = (n: number) => new Date(Date.now() + n * 86400_000);

  const companyIds = [CO.demoLabs, CO8.nimbus];
  // Idempotent teardown (child rows cascade on company delete; interviews cascade
  // on application delete).
  await prisma.companyFollow.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyMember.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyLocation.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companySocialLink.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyBenefit.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.companyCultureMedia.deleteMany({ where: { companyId: { in: companyIds } } });
  await prisma.post.deleteMany({ where: { id: { in: Object.values(POST8) } } });
  await prisma.event.deleteMany({ where: { id: { in: Object.values(EVT8) } } });
  await prisma.job.deleteMany({ where: { id: { in: Object.values(JOB8) } } });
  await prisma.company.deleteMany({ where: { id: { in: [CO8.nimbus] } } });
  await prisma.report.deleteMany({
    where: { entityType: 'company', entityId: { in: companyIds } },
  });

  // Banner + culture media for the full chrome.
  await prisma.mediaAsset.createMany({
    data: [
      {
        id: MEDIA8.banner,
        ownerUserId: DEMO.ada,
        kind: 'company_banner',
        storageKey: 'seed/demo-labs-banner.png',
        contentType: 'image/png',
        byteSize: 4096,
        status: 'ready',
      },
      {
        id: MEDIA8.culture1,
        ownerUserId: DEMO.ada,
        kind: 'post_media',
        storageKey: 'seed/demo-labs-culture1.png',
        contentType: 'image/png',
        byteSize: 4096,
        status: 'ready',
      },
      {
        id: MEDIA8.culture2,
        ownerUserId: DEMO.ada,
        kind: 'post_media',
        storageKey: 'seed/demo-labs-culture2.png',
        contentType: 'image/png',
        byteSize: 4096,
        status: 'ready',
      },
    ],
    skipDuplicates: true,
  });

  // Upgrade Demo Labs to full chrome.
  await prisma.company.update({
    where: { id: CO.demoLabs },
    data: {
      bannerMediaId: MEDIA8.banner,
      description: 'The professional graph for builders.',
      size: 's10_20',
      companyType: 'startup',
      websiteUrl: 'https://demolabs.example.com',
      investmentStage: 'series_a',
      followerCount: 3,
    },
  });
  await prisma.companyLocation.createMany({
    data: [
      { companyId: CO.demoLabs, location: 'Bengaluru' },
      { companyId: CO.demoLabs, location: 'Remote' },
    ],
  });
  await prisma.companySocialLink.createMany({
    data: [
      {
        companyId: CO.demoLabs,
        platform: 'linkedin',
        url: 'https://linkedin.com/company/demolabs',
      },
      { companyId: CO.demoLabs, platform: 'x', url: 'https://x.com/demolabs' },
      { companyId: CO.demoLabs, platform: 'github', url: 'https://github.com/demolabs' },
    ],
  });
  await prisma.companyBenefit.createMany({
    data: [
      { companyId: CO.demoLabs, benefit: 'Health insurance' },
      { companyId: CO.demoLabs, benefit: 'Remote-friendly' },
      { companyId: CO.demoLabs, benefit: 'Learning budget' },
    ],
  });
  await prisma.companyCultureMedia.createMany({
    data: [
      { companyId: CO.demoLabs, mediaId: MEDIA8.culture1, ordinal: 0 },
      { companyId: CO.demoLabs, mediaId: MEDIA8.culture2, ordinal: 1 },
    ],
  });

  // Second live company (mine-list + cross-company-403 fixture).
  await prisma.company.create({
    data: {
      id: CO8.nimbus,
      name: 'Nimbus Analytics',
      tagline: 'Data, distilled',
      description: 'Analytics for the modern team.',
      industryTags: ['analytics', 'saas'],
      size: 's20_50',
      companyType: 'smb',
      investmentStage: 'seed',
      followerCount: 0,
      createdBy: DEMO.grace,
    },
  });

  // Members — Demo Labs (People-tab fixture) + Nimbus (different admin).
  await prisma.companyMember.createMany({
    data: [
      { companyId: CO.demoLabs, userId: DEMO.ada, role: 'admin', title: 'Founder' },
      { companyId: CO.demoLabs, userId: DEMO.linus, role: 'moderator', title: 'Recruiter' },
      { companyId: CO.demoLabs, userId: DEMO.grace, role: 'member', title: 'Engineer' },
      { companyId: CO8.nimbus, userId: DEMO.grace, role: 'admin', title: 'Founder' },
    ],
  });

  // Follows (job.published fan-out demo; counter matches 3).
  await prisma.companyFollow.createMany({
    data: [
      { companyId: CO.demoLabs, userId: DEMO.grace },
      { companyId: CO.demoLabs, userId: DEMO.linus },
      { companyId: CO.demoLabs, userId: DEMO.ada },
    ],
    skipDuplicates: true,
  });

  // Pipeline states — advance the seeded applications (Stage 7 seeded 'applied').
  const graceApp = await prisma.jobApplication.findUnique({
    where: { jobId_applicantId: { jobId: JOB.backend, applicantId: DEMO.grace } },
    select: { id: true },
  });
  const linusApp = await prisma.jobApplication.findUnique({
    where: { jobId_applicantId: { jobId: JOB.internship, applicantId: DEMO.linus } },
    select: { id: true },
  });
  if (graceApp) {
    await prisma.jobApplication.update({
      where: { id: graceApp.id },
      data: { status: 'shortlisted' },
    });
  }
  if (linusApp) {
    await prisma.jobApplication.update({
      where: { id: linusApp.id },
      data: { status: 'under_review' },
    });
  }

  // Interviews — one per tab, hung off grace's application.
  if (graceApp) {
    await prisma.interview.createMany({
      data: [
        {
          id: generateId(),
          applicationId: graceApp.id,
          scheduledAt: inDays(2),
          durationMinutes: 45,
          mode: 'online',
          assignedTo: DEMO.linus,
          status: 'scheduled',
          createdBy: DEMO.linus,
        },
        {
          id: generateId(),
          applicationId: graceApp.id,
          scheduledAt: days(3),
          durationMinutes: 30,
          mode: 'online',
          status: 'completed',
          createdBy: DEMO.linus,
        },
        {
          id: generateId(),
          applicationId: graceApp.id,
          scheduledAt: days(1),
          durationMinutes: 30,
          mode: 'in_person',
          status: 'cancelled',
          createdBy: DEMO.linus,
        },
      ],
    });
  }

  // Paused job (panel + seeker-semantics demo).
  await prisma.job.create({
    data: {
      id: JOB8.paused,
      companyId: CO.demoLabs,
      roleTitle: 'Platform Engineer (Hiring Paused)',
      employmentType: 'full_time',
      workMode: 'remote',
      urgency: 'none',
      hiringContactId: DEMO.ada,
      status: 'paused',
      postedAt: days(5),
    },
  });
  await prisma.jobSkillRequired.createMany({
    data: [
      { jobId: JOB8.paused, skill: 'go' },
      { jobId: JOB8.paused, skill: 'kubernetes' },
    ],
    skipDuplicates: true,
  });

  // Share card (feed post projection of the Backend Engineer job).
  await prisma.post.create({
    data: {
      id: POST8.shareFeed,
      authorId: DEMO.linus,
      postType: 'job',
      visibility: 'everyone',
      jobId: JOB.backend,
      companyId: CO.demoLabs,
      status: 'published',
    },
  });

  // Company event under Demo Labs (overview rail + follower-notification fixture).
  await prisma.event.create({
    data: {
      id: EVT8.companyEvent,
      creatorId: DEMO.ada,
      companyId: CO.demoLabs,
      title: 'Demo Labs Hiring Meetup',
      description: 'Meet the team and learn about open roles.',
      startAt: inDays(7),
      endAt: inDays(7 + 0.1),
      timezone: 'Asia/Kolkata',
      venue: 'Bengaluru HQ',
      category: 'career',
      eventType: 'career',
      priceType: 'free',
      status: 'upcoming',
    },
  });

  // One pending company report.
  await prisma.report.create({
    data: {
      id: generateId(),
      reporterId: DEMO.linus,
      entityType: 'company',
      entityId: CO8.nimbus,
      communityId: null,
      reason: 'impersonation',
      status: 'pending',
    },
  });

  // Search docs so company/job buckets have content pre-worker.
  await prisma.searchDocument.deleteMany({
    where: {
      entityType: { in: ['company', 'job'] },
      entityId: { in: [CO.demoLabs, CO8.nimbus, JOB.backend] },
    },
  });
  await prisma.searchDocument.createMany({
    data: [
      searchDoc(
        'company',
        CO.demoLabs,
        'Hatch Demo Labs',
        'the professional graph ai saas bengaluru remote',
        null,
        null,
      ),
      searchDoc(
        'company',
        CO8.nimbus,
        'Nimbus Analytics',
        'data distilled analytics saas',
        null,
        null,
      ),
      searchDoc(
        'job',
        JOB.backend,
        'Backend Engineer',
        'python redis postgresql bengaluru hatch demo labs',
        DEMO.ada,
        null,
      ),
    ],
    skipDuplicates: true,
  });
}

async function seedStage9WorkSection() {
  console.log('🌱 Seeding Stage 9 work section (skills, intents, vouches, shares, analytics)...');
  const work = DEMO.workAda; // Ada's "Hatch MVP" work (post_type='work', everyone)

  // Idempotent teardown of the Stage-9 rows for this work.
  await prisma.workVouch.deleteMany({ where: { postId: work } });
  await prisma.workSkill.deleteMany({ where: { postId: work } });
  await prisma.workIntent.deleteMany({ where: { postId: work } });
  await prisma.workCommunityShare.deleteMany({ where: { postId: work } });
  await prisma.workView.deleteMany({ where: { postId: work } });
  await prisma.workLinkClick.deleteMany({ where: { postId: work } });
  await prisma.workDailyStat.deleteMany({ where: { postId: work } });

  // Skills (≤10, lowercased) + intents (one per type).
  await prisma.workSkill.createMany({
    data: [
      { postId: work, skill: 'typescript' },
      { postId: work, skill: 'react' },
      { postId: work, skill: 'product' },
    ],
  });

  // A COMPLETED Vinden report, so the highest-weighted job-matching source
  // (verified work skills) is actually exercisable in dev. Without this every
  // seeded profile ranks on résumé keywords alone and `verified_skill_count`
  // is 0 everywhere — the headline feature is invisible locally.
  // Fixture only: the seed never calls the sidecar or Groq.
  await prisma.workVerification.deleteMany({ where: { postId: work } });
  await prisma.workVerification.create({
    data: {
      postId: work,
      status: 'completed',
      sourceType: 'github',
      sourceRef: 'https://github.com/hatch-demo/hatch-mvp',
      // Above VERIFIED_THRESHOLD (60) and under the ownership cap (~76).
      confidence: 72,
      workScore: 78,
      detectedSkills: ['typescript', 'react'],
      // Per-skill scores: 'product' scores below the 61 bar on code evidence,
      // so it stays a claim while the two it can prove become verified.
      skillScores: [
        { skill: 'typescript', score: 88 },
        { skill: 'react', score: 79 },
        { skill: 'product', score: 34 },
      ],
      reportVersion: 'v1',
      completedAt: new Date(),
    },
  });
  await prisma.workIntent.createMany({
    data: [
      {
        id: generateId(),
        postId: work,
        intentType: 'collaborators',
        detail: 'Backend Developer — FastAPI',
        status: 'open',
      },
      { id: generateId(), postId: work, intentType: 'opportunities', status: 'open' },
    ],
  });

  // Vouches from Ada's connections. Grace → typescript + react; Linus → typescript.
  // (Demonstrates the withdraw path: Linus's earlier 'product' vouch was removed,
  // so it is absent here — net vouch_count = 3.)
  await prisma.workVouch.createMany({
    data: [
      {
        id: generateId(),
        postId: work,
        voucherId: DEMO.grace,
        skill: 'typescript',
        note: 'Rock-solid types.',
      },
      { id: generateId(), postId: work, voucherId: DEMO.grace, skill: 'react' },
      { id: generateId(), postId: work, voucherId: DEMO.linus, skill: 'typescript' },
    ],
  });

  // Views over 3 days incl. the Stage-8 recruiters (Linus mod@DemoLabs, Grace admin@Nimbus).
  const day = (n: number) => new Date(Date.now() - n * 86400_000);
  await prisma.workView.createMany({
    data: [
      {
        id: generateId(),
        postId: work,
        viewerId: DEMO.grace,
        isRecruiter: true,
        dwellSeconds: 30,
        source: 'feed',
        viewedAt: day(2),
      },
      {
        id: generateId(),
        postId: work,
        viewerId: DEMO.linus,
        isRecruiter: true,
        dwellSeconds: 45,
        source: 'profile',
        viewedAt: day(2),
      },
      {
        id: generateId(),
        postId: work,
        viewerId: DEMO.grace,
        isRecruiter: true,
        dwellSeconds: 20,
        source: 'feed',
        viewedAt: day(1),
      },
      {
        id: generateId(),
        postId: work,
        viewerId: DEMO.linus,
        isRecruiter: true,
        dwellSeconds: 60,
        source: 'community',
        viewedAt: day(0),
      },
    ],
  });
  await prisma.workLinkClick.create({
    data: {
      id: generateId(),
      postId: work,
      clickerId: DEMO.grace,
      linkType: 'github',
      clickedAt: day(2),
    },
  });

  // Denorm counters consistent with the rows above.
  await prisma.portfolio.update({
    where: { postId: work },
    data: { vouchCount: 3, viewCount: 4 },
  });

  // Pre-computed daily stats (the golden fixture the rollup would reproduce).
  const statRow = (
    n: number,
    views: number,
    unique: number,
    recruiter: number,
    clicks: number,
    vouches: number,
  ) => ({
    postId: work,
    statDate: new Date(day(n).toISOString().slice(0, 10)),
    views,
    uniqueViews: unique,
    recruiterViews: recruiter,
    linkClicks: clicks,
    vouchesGained: vouches,
    commentsGained: 0,
  });
  await prisma.workDailyStat.createMany({
    data: [statRow(2, 2, 2, 2, 1, 0), statRow(1, 1, 1, 1, 0, 0), statRow(0, 1, 1, 1, 0, 0)],
    skipDuplicates: true,
  });

  // Share the work into "Student Founders" (Ada is an active admin there).
  const studentFounders = await prisma.community.findFirst({
    where: { name: 'Student Founders' },
    select: { id: true },
  });
  if (studentFounders) {
    await prisma.workCommunityShare.upsert({
      where: { postId_communityId: { postId: work, communityId: studentFounders.id } },
      create: { postId: work, communityId: studentFounders.id, sharedBy: DEMO.ada },
      update: {},
    });
  }
}

// ---- Browsable jobs catalog -------------------------------------------------
//
// seedStage7Jobs() above is a FIXTURE set: eight jobs on one company, most of
// them deliberately unusable (expired / closed / draft / under a soft-deleted
// company) to exercise edge cases. It leaves the Jobs tab looking empty.
//
// This adds a catalog you can actually browse. Two things drive what a viewer
// sees, so the spread is deliberate:
//   * GET /jobs AND-filters on the viewer's job_preferences (role ILIKE,
//     work mode, employment type, salary overlap, skills, company size /
//     investment stage / markets). A narrow catalog means an empty feed the
//     moment someone saves preferences, so roles, modes and types are spread
//     wide and a few jobs leave salary undisclosed (those pass every salary
//     filter, since the predicate treats NULL/NULL as "always overlaps").
//   * Ordering is recency only — `posted_at DESC` — so postedAt is staggered
//     across the last three weeks and every row stays under the 90-day
//     expired-warning threshold.
//
// Hiring contacts are Ada (fresh last_active_at → "Recruiter active" chip, and
// survives the `onlyResponsive` filter) and Grace. Linus is left alone: his
// stale timestamp is seedStage7Jobs' non-responsive fixture.

const CAT_CO = {
  northwind: '01900001-0000-7000-8000-000000000101',
  lumen: '01900001-0000-7000-8000-000000000102',
  saffron: '01900001-0000-7000-8000-000000000103',
  meridian: '01900001-0000-7000-8000-000000000104',
  helix: '01900001-0000-7000-8000-000000000105',
  ridge: '01900001-0000-7000-8000-000000000106',
  atlas: '01900001-0000-7000-8000-000000000107',
  verdant: '01900001-0000-7000-8000-000000000108',
};

async function seedJobsCatalog() {
  console.log('🌱 Seeding browsable jobs catalog...');

  const days = (n: number) => new Date(Date.now() - n * 86400_000);
  const jobId = (n: number) =>
    `01900001-0000-7000-8000-0000000002${n.toString(16).padStart(2, '0')}`;

  type CatalogJob = {
    companyId: string;
    roleTitle: string;
    employmentType: any;
    workMode: any;
    salaryMin?: number;
    salaryMax?: number;
    urgency?: any;
    visaSponsorship?: boolean;
    hiringContactId: string;
    postedDaysAgo: number;
    description: string;
    skills: string[];
    locations?: string[];
  };

  const jobs: CatalogJob[] = [
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'Senior Frontend Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2800000,
      salaryMax: 4200000,
      urgency: 'hiring_urgently',
      hiringContactId: DEMO.ada,
      postedDaysAgo: 1,
      description:
        'Own the web client end to end — React, TypeScript and a design system you will help shape. You will work directly with design on the flows that matter most, and you will be expected to have opinions about performance and accessibility.',
      skills: ['react', 'typescript', 'css', 'accessibility'],
      locations: ['Bengaluru', 'Remote'],
    },
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'Product Designer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 1800000,
      salaryMax: 2800000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 2,
      description:
        'Design end-to-end product flows for a small, fast team. You will run your own discovery, ship in weekly cycles, and sit close enough to engineering that your handoffs are conversations rather than documents.',
      skills: ['figma', 'design systems', 'user research', 'prototyping'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'Engineering Manager',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 4500000,
      salaryMax: 6500000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 12,
      description:
        'Lead a team of six across platform and product surfaces. This is a hands-on management role — roughly a day a week in the codebase — with real ownership of hiring and technical direction.',
      skills: ['leadership', 'hiring', 'architecture', 'mentoring', 'agile'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Backend Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2400000,
      salaryMax: 3600000,
      visaSponsorship: true,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 3,
      description:
        'Build and operate the services behind our billing and ledger stack. Correctness matters more than speed here — expect careful reviews, strong test discipline, and real ownership of what you ship.',
      skills: ['python', 'postgresql', 'redis', 'kubernetes'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Machine Learning Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 3200000,
      salaryMax: 5000000,
      urgency: 'hiring_urgently',
      visaSponsorship: true,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 4,
      description:
        'Take models from notebook to production: retrieval, ranking and evaluation for a product that is already in front of users. Strong Python and a healthy scepticism about offline metrics required.',
      skills: ['python', 'pytorch', 'nlp', 'mlops'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Site Reliability Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      // Salary undisclosed on purpose — passes every salary filter.
      hiringContactId: DEMO.grace,
      postedDaysAgo: 8,
      description:
        'Keep a multi-region platform boring. You will own observability, incident response and the paved paths that let product teams deploy without asking permission.',
      skills: ['kubernetes', 'terraform', 'observability', 'aws'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Data Analyst',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 1200000,
      salaryMax: 1900000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 6,
      description:
        'Sit with the growth and ops teams and answer the questions that actually change decisions. SQL is the day job; the harder part is knowing which number is worth chasing.',
      skills: ['sql', 'python', 'dashboards', 'experimentation'],
      locations: ['Mumbai'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Product Manager',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2200000,
      salaryMax: 3400000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 9,
      description:
        'Own a revenue surface end to end. You will be the person who decides what does not get built, and who explains that decision to the people who wanted it.',
      skills: ['product strategy', 'analytics', 'roadmapping', 'sql', 'stakeholder management'],
      locations: ['Mumbai', 'Pune'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Marketing Manager',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 1400000,
      salaryMax: 2200000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 14,
      description:
        'Run lifecycle and content for a consumer brand with an engaged audience. Half strategy, half getting things out of the door on time.',
      skills: ['content marketing', 'seo', 'lifecycle', 'copywriting'],
      locations: ['Mumbai'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Customer Success Associate',
      employmentType: 'part_time',
      workMode: 'hybrid',
      salaryMin: 600000,
      salaryMax: 900000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 16,
      description:
        'Be the first human our customers speak to. Part-time, roughly 20 hours a week, with real influence over how we fix the things that keep coming up.',
      skills: ['communication', 'crm', 'support', 'onboarding', 'account management'],
      locations: ['Mumbai'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'Founding Engineer',
      employmentType: 'co_founder',
      workMode: 'remote',
      // Equity-led — no salary band.
      urgency: 'hiring_urgently',
      hiringContactId: DEMO.ada,
      postedDaysAgo: 2,
      description:
        'Two people, a working prototype and a pilot customer. You would own the whole technical surface and take meaningful equity for the risk. Expect the first year to be unglamorous.',
      skills: ['typescript', 'postgresql', 'product sense', 'react', 'aws'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'Mobile Engineer (React Native)',
      employmentType: 'contract',
      workMode: 'remote',
      salaryMin: 1500000,
      salaryMax: 2400000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 5,
      description:
        'Six-month contract to take our React Native app from internal beta to store release. Expo, native modules where necessary, and a real say in what ships.',
      skills: ['react native', 'expo', 'typescript', 'ios'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'UX Research Intern',
      employmentType: 'internship',
      workMode: 'hybrid',
      salaryMin: 300000,
      salaryMax: 480000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 7,
      description:
        'Six-month internship with a real research practice, not a coffee run. You will run sessions, synthesise, and present findings to people who will act on them.',
      skills: ['user research', 'interviewing', 'synthesis', 'usability testing', 'figma'],
      locations: ['Delhi'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'Technical Writer',
      employmentType: 'freelance',
      workMode: 'remote',
      salaryMin: 900000,
      salaryMax: 1500000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 18,
      description:
        'Freelance, roughly two days a week, documenting a developer API that engineers actually read. Writing samples matter more than years of experience.',
      skills: ['technical writing', 'api documentation', 'markdown', 'git', 'openapi'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'QA Automation Engineer',
      employmentType: 'contract',
      workMode: 'onsite',
      salaryMin: 1000000,
      salaryMax: 1600000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 20,
      description:
        'Build the end-to-end suite that lets us release on Fridays without flinching. Playwright, CI ownership, and licence to delete flaky tests.',
      skills: ['playwright', 'typescript', 'ci', 'test automation'],
      locations: ['Hyderabad'],
    },

    // ---- Engineering: platform & backend ----
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Staff Engineer, Platform',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 6000000,
      salaryMax: 9000000,
      visaSponsorship: true,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 3,
      description:
        'Set the technical direction for the services that move money: idempotency, exactly-once semantics, and a migration path off the monolith that does not require a big-bang cutover. You will write designs the whole engineering org reads, then build the hardest third of them yourself. Expect deep code review, on-call for what you ship, and a strong say in what we do not build.',
      skills: ['go', 'distributed systems', 'postgresql', 'kafka', 'system design'],
      locations: ['Remote', 'Bengaluru'],
    },
    {
      companyId: CAT_CO.atlas,
      roleTitle: 'Backend Engineer (Go)',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2400000,
      salaryMax: 3600000,
      urgency: 'hiring_urgently',
      hiringContactId: DEMO.grace,
      postedDaysAgo: 2,
      description:
        'Our routing engine assigns thousands of shipments an hour and every second of latency costs a truck. You will own the dispatch service end to end — the solver, the API in front of it, and the queue behind it. Comfortable with profilers and unbothered by a pager rotation is the profile we are after.',
      skills: ['go', 'postgresql', 'redis', 'grpc', 'docker'],
      locations: ['Pune'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Data Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2200000,
      salaryMax: 3400000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 6,
      description:
        'Own the pipelines that finance and product both trust — ingestion, dbt models, and the tests that catch a bad number before a dashboard does. Batch today, streaming where it earns its keep. You will be the person who decides what "revenue" means in the warehouse.',
      skills: ['python', 'sql', 'dbt', 'airflow', 'spark'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Database Reliability Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 3000000,
      salaryMax: 4600000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 15,
      description:
        'Postgres at a few terabytes, and the interesting problems that come with it: partitioning, zero-downtime migrations, replica lag, and query plans that changed overnight. You will be the person the team calls before a schema change, not after.',
      skills: ['postgresql', 'sql', 'performance tuning', 'linux', 'terraform'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'DevOps Engineer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2000000,
      salaryMax: 3200000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 9,
      description:
        'Take our deploy pipeline from "works if you know the trick" to something a first-week engineer can use safely. Terraform for everything, one paved road to production, and observability that answers questions instead of raising them.',
      skills: ['kubernetes', 'terraform', 'aws', 'ci', 'prometheus'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.ridge,
      roleTitle: 'Cloud Infrastructure Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2600000,
      salaryMax: 4000000,
      visaSponsorship: true,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 4,
      description:
        'Build the multi-account AWS foundation our detection platform runs on — landing zones, least-privilege IAM, and cost that scales sub-linearly with customers. Half the job is infrastructure; the other half is convincing product teams the paved road is faster than the shortcut.',
      skills: ['aws', 'terraform', 'kubernetes', 'iam', 'python'],
      locations: ['Remote'],
    },

    // ---- Engineering: product & full-stack ----
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'Full-Stack Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2200000,
      salaryMax: 3400000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 5,
      description:
        'Ship whole features rather than halves of them: schema, API, and the screen the user actually touches. Small team, short review cycles, and no ticket that ends at "backend done". Node and React today; we care more that you can hold both ends than which framework you last used.',
      skills: ['typescript', 'node.js', 'react', 'postgresql', 'rest apis'],
      locations: ['Remote', 'Bengaluru'],
    },
    {
      companyId: CAT_CO.atlas,
      roleTitle: 'Frontend Engineer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 1800000,
      salaryMax: 2800000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 8,
      description:
        'The dispatch console is where our operators live for eight hours a day, so latency and keyboard ergonomics matter more than animation. You will work on dense data tables, real-time updates over websockets, and a component library shared with two other teams.',
      skills: ['react', 'typescript', 'websockets', 'css', 'performance'],
      locations: ['Pune'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'Android Engineer (Kotlin)',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2000000,
      salaryMax: 3200000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 7,
      description:
        'First dedicated Android hire — you inherit a codebase a React Native team wrote and get to decide what stays. Offline-first sync, a Compose rewrite of the main flow, and Play Store releases you own from cut to rollout.',
      skills: ['kotlin', 'jetpack compose', 'android', 'coroutines', 'sqlite'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'iOS Engineer (Swift)',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2000000,
      salaryMax: 3200000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 7,
      description:
        'Own the iOS app end to end — SwiftUI where it fits, UIKit where it does not, and a widget people keep on their home screen. You will work directly with the founder on what ships, which means shorter arguments and faster releases.',
      skills: ['swift', 'swiftui', 'ios', 'core data', 'xcode'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.verdant,
      roleTitle: 'Embedded Systems Engineer',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 1800000,
      salaryMax: 2900000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 11,
      description:
        'Firmware for the inverter controller sitting on a few thousand roofs — C on constrained hardware, OTA updates that cannot brick a unit, and telemetry over flaky rural connectivity. You will spend real time on a bench with an oscilloscope, not only in an editor.',
      skills: ['c', 'embedded linux', 'rtos', 'mqtt', 'firmware'],
      locations: ['Chennai'],
    },
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'Software Engineering Intern (Backend)',
      employmentType: 'internship',
      workMode: 'hybrid',
      salaryMin: 480000,
      salaryMax: 720000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 3,
      description:
        'Six months, paid, with a real service to own rather than a sandbox project. You will pair with a senior engineer weekly, ship to production in your first fortnight, and leave with something you can point at in a code review. We hire from this pool first.',
      skills: ['python', 'sql', 'git', 'rest apis'],
      locations: ['Bengaluru'],
    },

    // ---- Engineering: AI / data science ----
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'AI Engineer (LLM Applications)',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 3000000,
      salaryMax: 5000000,
      urgency: 'hiring_urgently',
      visaSponsorship: true,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 1,
      description:
        'Take our retrieval pipeline from demo-quality to something we can charge for: evaluation harnesses, prompt regression tests, and honest latency and cost budgets. You should be as comfortable reading a paper as arguing that we do not need the technique in it.',
      skills: ['python', 'llm', 'rag', 'pytorch', 'vector databases'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.helix,
      roleTitle: 'Computer Vision Engineer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2800000,
      salaryMax: 4400000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 10,
      description:
        'Segmentation and measurement on medical imaging, where a false negative is a clinical event and not a metric. You will work alongside two radiologists, own the training pipeline, and write the documentation that goes into a regulatory submission.',
      skills: ['python', 'pytorch', 'computer vision', 'opencv', 'dicom'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.helix,
      roleTitle: 'Data Scientist',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2400000,
      salaryMax: 3800000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 13,
      description:
        'Answer questions that change what we build: which cohorts stick, which alerts clinicians ignore, and whether last quarter\'s model actually helped. Heavy on causal reasoning and experiment design, lighter on dashboard maintenance than you might fear.',
      skills: ['python', 'sql', 'statistics', 'experimentation', 'pandas'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.helix,
      roleTitle: 'Analytics Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 1900000,
      salaryMax: 3000000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 17,
      description:
        'Sit between the warehouse and the people asking it questions. You will model the clinical and billing domains in dbt, kill the six competing definitions of "active patient", and make self-serve mean something.',
      skills: ['dbt', 'sql', 'snowflake', 'data modeling', 'python'],
      locations: ['Remote'],
    },

    // ---- Engineering: security, performance, support ----
    {
      companyId: CAT_CO.ridge,
      roleTitle: 'Security Engineer (Detection)',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 2800000,
      salaryMax: 4400000,
      urgency: 'hiring_urgently',
      hiringContactId: DEMO.grace,
      postedDaysAgo: 2,
      description:
        'Write the detections our customers page on. That means reading a lot of attacker tradecraft, turning it into rules that survive contact with noisy production telemetry, and being ruthless about false positives — an alert nobody trusts is worse than no alert.',
      skills: ['python', 'threat detection', 'siem', 'aws', 'incident response'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.ridge,
      roleTitle: 'Application Security Engineer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2600000,
      salaryMax: 4000000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 14,
      description:
        'Shift-left in practice rather than on a slide: threat models at design review, a SAST pipeline tuned to a signal-to-noise ratio engineers tolerate, and a bug bounty you triage. You will break our own product regularly and write up how.',
      skills: ['appsec', 'threat modeling', 'sast', 'python', 'owasp'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.atlas,
      roleTitle: 'Performance Engineer',
      employmentType: 'contract',
      workMode: 'remote',
      salaryMin: 1600000,
      salaryMax: 2600000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 21,
      description:
        'Six-month engagement with a clear brief: our p99 doubled over two quarters and we need it back. Profiling, load modelling, and a written record of what you changed and what it bought — the point is that the team can keep the gains after you leave.',
      skills: ['profiling', 'load testing', 'go', 'postgresql', 'observability'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.atlas,
      roleTitle: 'Technical Support Engineer',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 900000,
      salaryMax: 1500000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 16,
      description:
        'The escalation point between operators and engineering. You will read logs and write SQL daily, reproduce the gnarly ones yourself, and file bugs good enough that an engineer can start without asking you anything.',
      skills: ['sql', 'linux', 'debugging', 'apis', 'zendesk'],
      locations: ['Pune'],
    },
    {
      companyId: CAT_CO.meridian,
      roleTitle: 'Developer Advocate',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 1800000,
      salaryMax: 2800000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 19,
      description:
        'Half engineer, half writer. You will build the sample apps, keep the quickstart honest as the API changes, and bring back the feedback developers will not put in a survey. Conference travel exists but is not the job.',
      skills: ['technical writing', 'typescript', 'developer relations', 'public speaking', 'apis'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.verdant,
      roleTitle: 'IoT Platform Engineer',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 2000000,
      salaryMax: 3200000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 12,
      description:
        'The cloud half of the solar fleet: ingesting telemetry from tens of thousands of devices, a time-series store that stays cheap, and the firmware rollout service that can halt a bad update in minutes. Backend work with hardware consequences.',
      skills: ['python', 'mqtt', 'timescaledb', 'aws iot', 'kubernetes'],
      locations: ['Chennai', 'Remote'],
    },

    // ---- Non-tech ----
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Sales Development Representative',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 600000,
      salaryMax: 1100000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 4,
      description:
        'First conversation with every inbound lead, and the outbound list when inbound is quiet. You will own the top of the funnel: qualify honestly, book meetings that hold, and keep the CRM clean enough that forecasting means something. Commission on top of the band above.',
      skills: ['sales', 'crm', 'lead generation', 'communication', 'negotiation'],
      locations: ['Mumbai'],
    },
    {
      companyId: CAT_CO.northwind,
      roleTitle: 'People Operations Manager',
      employmentType: 'full_time',
      workMode: 'hybrid',
      salaryMin: 1400000,
      salaryMax: 2200000,
      hiringContactId: DEMO.ada,
      postedDaysAgo: 6,
      description:
        'Own the employee lifecycle for a 40-person studio: onboarding that does not lose people in week one, a compensation framework we can defend, and the policy work nobody volunteers for. You will report to the founder and have room to disagree with them.',
      skills: ['people operations', 'recruiting', 'compensation', 'employee relations', 'hr policy'],
      locations: ['Bengaluru'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Finance Analyst',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 1000000,
      salaryMax: 1700000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 18,
      description:
        'Own the monthly close, the unit-economics model, and the board pack that comes out of both. Consumer margins are thin enough that a mis-modelled freight assumption is a real problem — the job is to catch that before the quarter does.',
      skills: ['financial modeling', 'excel', 'accounting', 'forecasting', 'sql'],
      locations: ['Mumbai'],
    },
    {
      companyId: CAT_CO.saffron,
      roleTitle: 'Content Marketing Specialist',
      employmentType: 'full_time',
      workMode: 'remote',
      salaryMin: 800000,
      salaryMax: 1400000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 9,
      description:
        'Write the long-form and the short-form, and know which one a channel deserves. You will own the editorial calendar, brief freelancers, and report on what actually moved sign-ups rather than what got applause.',
      skills: ['copywriting', 'content strategy', 'seo', 'social media', 'analytics'],
      locations: ['Remote'],
    },
    {
      companyId: CAT_CO.atlas,
      roleTitle: 'Operations Coordinator',
      employmentType: 'full_time',
      workMode: 'onsite',
      salaryMin: 550000,
      salaryMax: 950000,
      urgency: 'hiring_urgently',
      hiringContactId: DEMO.ada,
      postedDaysAgo: 5,
      description:
        'Keep the day moving: driver rosters, exception handling when a route breaks, and the phone calls that stop a delayed shipment becoming a lost customer. Shift work, high tempo, and a direct line to the engineers building the tools you use.',
      skills: ['operations', 'scheduling', 'vendor management', 'excel', 'communication'],
      locations: ['Pune'],
    },
    {
      companyId: CAT_CO.lumen,
      roleTitle: 'Technical Recruiter',
      employmentType: 'contract',
      workMode: 'remote',
      salaryMin: 1200000,
      salaryMax: 1900000,
      hiringContactId: DEMO.grace,
      postedDaysAgo: 22,
      description:
        'Twelve-month contract to run engineering hiring end to end — sourcing, structured loops, and closing. You will be trusted to push back on a scorecard that is really three roles in a trenchcoat, and to tell a hiring manager when their process is the bottleneck.',
      skills: ['technical recruiting', 'sourcing', 'interviewing', 'ats', 'employer branding'],
      locations: ['Remote'],
    },
  ];

  const ids = jobs.map((_, i) => jobId(i + 1));

  // Idempotent teardown — children cascade from job/company deletes.
  await prisma.jobApplication.deleteMany({ where: { jobId: { in: ids } } });
  await prisma.job.deleteMany({ where: { id: { in: ids } } });
  await prisma.company.deleteMany({ where: { id: { in: Object.values(CAT_CO) } } });

  // Grace co-hosts several of these — keep her "recruiter active" like Ada.
  await prisma.user.update({ where: { id: DEMO.grace }, data: { lastActiveAt: new Date() } });

  // Company spread covers the size / stage / market preference filters.
  await prisma.company.createMany({
    data: [
      {
        id: CAT_CO.northwind,
        name: 'Northwind Studio',
        tagline: 'Design-led product studio',
        industryTags: ['saas', 'design'],
        size: 's20_50',
        companyType: 'startup',
        investmentStage: 'series_a',
        createdBy: DEMO.ada,
      },
      {
        id: CAT_CO.lumen,
        name: 'Lumen Systems',
        tagline: 'Infrastructure for money movement',
        industryTags: ['fintech', 'infrastructure'],
        size: 's50_plus',
        companyType: 'enterprise',
        investmentStage: 'series_b',
        createdBy: DEMO.ada,
      },
      {
        id: CAT_CO.saffron,
        name: 'Saffron & Co.',
        tagline: 'Consumer brands, built in India',
        industryTags: ['consumer', 'ecommerce'],
        size: 's20_50',
        companyType: 'smb',
        investmentStage: 'growth',
        createdBy: DEMO.ada,
      },
      {
        id: CAT_CO.meridian,
        name: 'Meridian Labs',
        tagline: 'Early-stage, pre-product-market-fit',
        industryTags: ['ai', 'developer tools'],
        size: 's1_5',
        companyType: 'startup',
        investmentStage: 'seed',
        createdBy: DEMO.ada,
      },
      {
        id: CAT_CO.helix,
        name: 'Helix Health',
        tagline: 'Clinical software that clinicians actually use',
        industryTags: ['healthtech', 'machine learning'],
        size: 's50_plus',
        companyType: 'enterprise',
        investmentStage: 'growth',
        createdBy: DEMO.grace,
      },
      {
        id: CAT_CO.ridge,
        name: 'Ridge Security',
        tagline: 'Detection and response for cloud-native teams',
        industryTags: ['security', 'infrastructure'],
        size: 's20_50',
        companyType: 'startup',
        investmentStage: 'series_b',
        createdBy: DEMO.grace,
      },
      {
        id: CAT_CO.atlas,
        name: 'Atlas Logistics',
        tagline: 'Freight, routed properly',
        industryTags: ['logistics', 'marketplace'],
        size: 's50_plus',
        companyType: 'enterprise',
        investmentStage: 'series_b',
        createdBy: DEMO.ada,
      },
      {
        id: CAT_CO.verdant,
        name: 'Verdant Energy',
        tagline: 'Hardware and software for rooftop solar',
        industryTags: ['climate', 'hardware'],
        size: 's20_50',
        companyType: 'startup',
        investmentStage: 'series_a',
        createdBy: DEMO.grace,
      },
    ],
  });

  for (const [i, j] of jobs.entries()) {
    const id = ids[i];
    await prisma.job.create({
      data: {
        id,
        companyId: j.companyId,
        roleTitle: j.roleTitle,
        employmentType: j.employmentType,
        workMode: j.workMode,
        salaryMin: j.salaryMin ?? null,
        salaryMax: j.salaryMax ?? null,
        visaSponsorship: j.visaSponsorship ?? false,
        description: j.description,
        urgency: j.urgency ?? 'none',
        status: 'active',
        hiringContactId: j.hiringContactId,
        postedAt: days(j.postedDaysAgo),
      },
    });
    await prisma.jobSkillRequired.createMany({
      data: j.skills.map((skill) => ({ jobId: id, skill })),
    });
    if (j.locations?.length) {
      await prisma.jobLocation.createMany({
        data: j.locations.map((location) => ({ jobId: id, location })),
      });
    }
  }

  console.log(`   ${jobs.length} active jobs across ${Object.keys(CAT_CO).length} companies`);
}

async function main() {
  console.log('🌱 Seeding...');
  await seedCommunities();
  await seedDemoContent();
  await seedMessaging();
  await seedStage5Communities();
  await seedStage6Events();
  await seedStage7Jobs();
  // After the Stage-7 fixtures: it resets Ada/Grace/Linus activity + preferences,
  // and the catalog refreshes Grace's last_active_at on top of that.
  await seedJobsCatalog();
  await seedStage8Company();
  await seedStage9WorkSection();
  console.log('✅ Seed complete');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
