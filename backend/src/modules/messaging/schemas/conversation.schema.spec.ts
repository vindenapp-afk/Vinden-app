import {
  createConversationSchema,
  patchConversationSchema,
  patchMyParticipantSchema,
  addParticipantsSchema,
  patchParticipantRoleSchema,
} from './conversation.schema';

const uuid = '01900000-0000-7000-8000-000000000001';
const uuid2 = '01900000-0000-7000-8000-000000000002';

describe('createConversationSchema', () => {
  it('accepts a direct conversation with a target user', () => {
    expect(createConversationSchema.safeParse({ type: 'direct', targetUserId: uuid }).success).toBe(
      true,
    );
  });

  it('rejects a direct conversation without a valid target uuid', () => {
    expect(createConversationSchema.safeParse({ type: 'direct' }).success).toBe(false);
    expect(
      createConversationSchema.safeParse({ type: 'direct', targetUserId: 'not-a-uuid' }).success,
    ).toBe(false);
  });

  it('accepts a group with title and members', () => {
    expect(
      createConversationSchema.safeParse({
        type: 'group',
        title: 'Team',
        memberIds: [uuid, uuid2],
      }).success,
    ).toBe(true);
  });

  it('rejects a group with an empty title', () => {
    expect(
      createConversationSchema.safeParse({ type: 'group', title: '   ', memberIds: [uuid] })
        .success,
    ).toBe(false);
  });

  it('rejects a group over 99 members (creator + 99 => 100 cap)', () => {
    const memberIds = Array.from(
      { length: 100 },
      (_, i) => `01900000-0000-7000-8000-${String(i).padStart(12, '0')}`,
    );
    expect(
      createConversationSchema.safeParse({ type: 'group', title: 'Big', memberIds }).success,
    ).toBe(false);
  });

  it('rejects a group with zero members', () => {
    expect(
      createConversationSchema.safeParse({ type: 'group', title: 'Lonely', memberIds: [] }).success,
    ).toBe(false);
  });

  it('rejects an unknown conversation type', () => {
    expect(createConversationSchema.safeParse({ type: 'community' }).success).toBe(false);
  });
});

describe('patchConversationSchema', () => {
  it('accepts a partial rename', () => {
    expect(patchConversationSchema.safeParse({ title: 'Renamed' }).success).toBe(true);
  });

  it('accepts nulling the avatar', () => {
    expect(patchConversationSchema.safeParse({ avatarMediaId: null }).success).toBe(true);
  });

  it('rejects an empty patch', () => {
    expect(patchConversationSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an invalid permission value', () => {
    expect(patchConversationSchema.safeParse({ sendPermission: 'nobody' }).success).toBe(false);
  });
});

describe('patchMyParticipantSchema', () => {
  it('accepts pref updates', () => {
    expect(
      patchMyParticipantSchema.safeParse({ isMuted: true, notifLevel: 'mentions' }).success,
    ).toBe(true);
  });

  it('rejects an empty patch', () => {
    expect(patchMyParticipantSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an invalid notif level', () => {
    expect(patchMyParticipantSchema.safeParse({ notifLevel: 'loud' }).success).toBe(false);
  });
});

describe('addParticipantsSchema', () => {
  it('accepts a bounded list of user ids', () => {
    expect(addParticipantsSchema.safeParse({ userIds: [uuid] }).success).toBe(true);
  });

  it('rejects an empty list', () => {
    expect(addParticipantsSchema.safeParse({ userIds: [] }).success).toBe(false);
  });
});

describe('patchParticipantRoleSchema', () => {
  it('accepts member/admin', () => {
    expect(patchParticipantRoleSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(patchParticipantRoleSchema.safeParse({ role: 'member' }).success).toBe(true);
  });

  it('rejects an unknown role', () => {
    expect(patchParticipantRoleSchema.safeParse({ role: 'owner' }).success).toBe(false);
  });
});
