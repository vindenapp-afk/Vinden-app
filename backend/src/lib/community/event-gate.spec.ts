import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { assertCanCreateCommunityEvent, getActiveCommunityRole } from './membership';

function mockPrisma(community: any, member: any) {
  return {
    community: { findFirst: jest.fn().mockResolvedValue(community) },
    communityMember: { findUnique: jest.fn().mockResolvedValue(member) },
  } as any;
}

describe('assertCanCreateCommunityEvent', () => {
  it('404s when the community is missing/deleted', async () => {
    const prisma = mockPrisma(null, null);
    await expect(assertCanCreateCommunityEvent(prisma, 'c1', 'u1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('403s when events are disabled', async () => {
    const prisma = mockPrisma(
      { eventsEnabled: false, eventAccess: 'everyone' },
      {
        role: 'admin',
        status: 'active',
      },
    );
    await expect(assertCanCreateCommunityEvent(prisma, 'c1', 'u1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('403s a non-active member', async () => {
    const prisma = mockPrisma(
      { eventsEnabled: true, eventAccess: 'everyone' },
      {
        role: 'member',
        status: 'banned',
      },
    );
    await expect(assertCanCreateCommunityEvent(prisma, 'c1', 'u1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it("event_access='everyone' admits any active member", async () => {
    const prisma = mockPrisma(
      { eventsEnabled: true, eventAccess: 'everyone' },
      {
        role: 'member',
        status: 'active',
      },
    );
    await expect(assertCanCreateCommunityEvent(prisma, 'c1', 'u1')).resolves.toBeUndefined();
  });

  it("event_access='admins' rejects a plain member but admits a moderator and admin", async () => {
    await expect(
      assertCanCreateCommunityEvent(
        mockPrisma(
          { eventsEnabled: true, eventAccess: 'admins' },
          { role: 'member', status: 'active' },
        ),
        'c1',
        'u1',
      ),
    ).rejects.toThrow(ForbiddenException);

    for (const role of ['moderator', 'admin']) {
      await expect(
        assertCanCreateCommunityEvent(
          mockPrisma({ eventsEnabled: true, eventAccess: 'admins' }, { role, status: 'active' }),
          'c1',
          'u1',
        ),
      ).resolves.toBeUndefined();
    }
  });
});

describe('getActiveCommunityRole', () => {
  it('returns null for a non-member or banned member', async () => {
    expect(await getActiveCommunityRole(mockPrisma(null, null), 'c1', 'u1')).toBeNull();
    expect(
      await getActiveCommunityRole(
        mockPrisma(null, { role: 'admin', status: 'banned' }),
        'c1',
        'u1',
      ),
    ).toBeNull();
  });

  it('returns the role for an active member', async () => {
    expect(
      await getActiveCommunityRole(
        mockPrisma(null, { role: 'admin', status: 'active' }),
        'c1',
        'u1',
      ),
    ).toBe('admin');
  });
});
