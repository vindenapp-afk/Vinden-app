import { IdentityService } from './identity.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

describe('IdentityService — purgeAccount (Stage 10)', () => {
  let service: IdentityService;
  let prisma: MockPrismaService;
  let dispatcher: { emit: jest.Mock };

  const pendingUser = {
    id: 'user-1',
    clerkId: 'local_abc',
    accountStatus: 'pending_deletion',
    deletedAt: new Date('2026-07-01T00:00:00Z'),
  };

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = { emit: jest.fn().mockResolvedValue(undefined) };
    service = new IdentityService(prisma as any, dispatcher as any);
  });

  it('skip-guards when the account is not pending deletion (cancel raced the job)', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...pendingUser, accountStatus: 'active' });

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('skip-guards when the user row is gone', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: false });
  });

  it('hard-deletes private rows and anonymizes the user row', async () => {
    prisma.user.findUnique.mockResolvedValue(pendingUser);
    prisma.user.update.mockResolvedValue({});

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: true });

    // Private/relationship rows hard-deleted
    expect(prisma.identity.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(prisma.userDevice.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(prisma.userConnection.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ userId: 'user-1' }, { connectionId: 'user-1' }] },
    });
    expect(prisma.workVouch.deleteMany).toHaveBeenCalledWith({
      where: { voucherId: 'user-1' },
    });

    // User row anonymized, never deleted (authored content survives)
    const update = prisma.user.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'user-1' });
    expect(update.data.firstName).toBe('Deleted');
    expect(update.data.primaryEmail).toBeNull();
    expect(update.data.username).toBeNull();
    expect(update.data.avatarUrl).toBeNull();

    expect(dispatcher.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'user.deleted', entity_id: 'user-1', actor_id: null }),
    );
  });

  it('purge is idempotent — re-running on an already-anonymized row still resolves', async () => {
    prisma.user.findUnique.mockResolvedValue(pendingUser);
    prisma.user.update.mockResolvedValue({});

    await expect(service.purgeAccount('user-1')).resolves.toEqual({ purged: true });
  });
});
