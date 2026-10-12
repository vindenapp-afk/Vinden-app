import { SettingsService, ACCOUNT_PURGE_DELAY_MS, purgeJobId } from './settings.service';
import { ACCOUNT_PURGE_JOB } from '../../lib/queue/job-names';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

describe('SettingsService', () => {
  let service: SettingsService;
  let prisma: MockPrismaService;
  let dispatcher: { emit: jest.Mock };
  let delayedJobs: { scheduleAt: jest.Mock; cancel: jest.Mock };
  let redis: { set: jest.Mock; del: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = { emit: jest.fn().mockResolvedValue(undefined) };
    delayedJobs = {
      scheduleAt: jest.fn().mockResolvedValue(undefined),
      cancel: jest.fn().mockResolvedValue(undefined),
    };
    redis = { set: jest.fn().mockResolvedValue('OK'), del: jest.fn() };
    service = new SettingsService(
      prisma as any,
      dispatcher as any,
      delayedJobs as any,
      redis as any,
      { disconnectUser: jest.fn().mockResolvedValue(0) } as any,
    );
  });

  describe('getNotificationSettings', () => {
    it('returns the existing settings row when present', async () => {
      prisma.userNotificationSettings.upsert.mockResolvedValue({
        userId: 'user-1',
        allEnabled: true,
      });

      const result = await service.getNotificationSettings('user-1');

      expect(result).toEqual({ userId: 'user-1', allEnabled: true });
      expect(prisma.userNotificationSettings.create).not.toHaveBeenCalled();
    });

    it('creates a default row on first read when none exists', async () => {
      prisma.userNotificationSettings.upsert.mockResolvedValue({
        userId: 'user-1',
        allEnabled: true,
      });

      const result = await service.getNotificationSettings('user-1');

      expect(prisma.userNotificationSettings.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        create: { userId: 'user-1' },
        update: { userId: 'user-1' },
      });
      expect(result.userId).toBe('user-1');
    });
  });

  describe('updateNotificationSettings', () => {
    it('upserts the settings row with the caller userId', async () => {
      prisma.userNotificationSettings.upsert.mockResolvedValue({
        userId: 'user-1',
        newConnections: false,
      });

      const result = await service.updateNotificationSettings('user-1', {
        newConnections: false,
      } as any);

      expect(prisma.userNotificationSettings.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        create: { userId: 'user-1', newConnections: false },
        update: { newConnections: false },
      });
      expect(result.newConnections).toBe(false);
    });
  });

  describe('updateInterests', () => {
    it('replaces the set: clears existing topics, then bulk-inserts', async () => {
      prisma.userTopic.deleteMany.mockResolvedValue({ count: 3 });
      prisma.userTopic.createMany.mockResolvedValue({ count: 2 });

      const result = await service.updateInterests('user-1', { topics: ['a', 'b'] } as any);

      // Delete-all + insert, both inside one $transaction — an additive
      // createMany would make deselecting a chip silently no-op.
      expect(prisma.userTopic.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(prisma.userTopic.createMany).toHaveBeenCalledWith({
        data: [
          { userId: 'user-1', topicName: 'a' },
          { userId: 'user-1', topicName: 'b' },
        ],
        skipDuplicates: true,
      });
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(result).toEqual({ success: true, topics: ['a', 'b'] });
    });

    it('de-duplicates and trims incoming topics', async () => {
      prisma.userTopic.deleteMany.mockResolvedValue({ count: 0 });
      prisma.userTopic.createMany.mockResolvedValue({ count: 1 });

      const result = await service.updateInterests('user-1', {
        topics: [' design ', 'design', ''],
      } as any);

      expect(result).toEqual({ success: true, topics: ['design'] });
    });
  });

  describe('getPrivacy', () => {
    // A user who never opened the Privacy screen has no row. That must read as
    // "defaults" (nothing hidden), never as "everything opted out".
    it('returns defaults when no row exists, without creating one', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue(null);

      const result = await service.getPrivacy('user-1');

      expect(result).toEqual({
        showOnProfile: {
          email: false,
          phone: false,
          location: true,
          school: true,
          companies: true,
        },
        postsVisibility: 'everyone',
        communityVisibility: 'everyone',
        contactVisibility: 'connections',
      });
      expect(prisma.userPrivacySettings.upsert).not.toHaveBeenCalled();
    });

    it('maps the flat row onto the nested showOnProfile shape', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue({
        userId: 'user-1',
        showEmail: true,
        showPhone: false,
        showLocation: false,
        showSchool: true,
        showCompanies: false,
        postsVisibility: 'connections',
        communityVisibility: 'no_one',
        contactVisibility: 'public',
      });

      const result = await service.getPrivacy('user-1');

      expect(result.showOnProfile).toEqual({
        email: true,
        phone: false,
        location: false,
        school: true,
        companies: false,
      });
      expect(result.postsVisibility).toBe('connections');
    });
  });

  describe('updatePrivacy', () => {
    it('flattens a partial showOnProfile without clobbering untouched flags', async () => {
      prisma.userPrivacySettings.upsert.mockResolvedValue({
        userId: 'user-1',
        showEmail: false,
        showPhone: false,
        showLocation: false,
        showSchool: true,
        showCompanies: true,
        postsVisibility: 'everyone',
        communityVisibility: 'everyone',
        contactVisibility: 'connections',
      });

      await service.updatePrivacy('user-1', { showOnProfile: { location: false } } as any);

      const arg = prisma.userPrivacySettings.upsert.mock.calls[0][0];
      expect(arg.update).toEqual({ showLocation: false });
      expect(arg.create).toEqual({ userId: 'user-1', showLocation: false });
    });
  });

  describe('listBlocked', () => {
    // Blocks live in user_connections; the blocked party is whichever side of
    // the pair isn't the caller, and the caller must be the one who blocked.
    it('resolves the other side of each pair regardless of column order', async () => {
      prisma.userConnection.findMany.mockResolvedValue([
        { userId: 'me', connectionId: 'them-1' },
        { userId: 'them-2', connectionId: 'me' },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'them-1', firstName: 'A', lastName: 'One', headline: null, avatarUrl: null },
        { id: 'them-2', firstName: 'B', lastName: null, headline: 'hi', avatarUrl: null },
      ]);

      const result = await service.listBlocked('me');

      expect(prisma.userConnection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { state: 'blocked', requestedBy: 'me' } }),
      );
      expect(result.items.map((i) => i.userId)).toEqual(['them-1', 'them-2']);
      expect(result.items[0].name).toBe('A One');
      expect(result.items[1].name).toBe('B');
    });

    it('drops deleted accounts rather than rendering ghost rows', async () => {
      prisma.userConnection.findMany.mockResolvedValue([{ userId: 'me', connectionId: 'gone' }]);
      prisma.user.findMany.mockResolvedValue([]);

      expect(await service.listBlocked('me')).toEqual({ items: [] });
    });

    it('short-circuits without a user query when nothing is blocked', async () => {
      prisma.userConnection.findMany.mockResolvedValue([]);

      expect(await service.listBlocked('me')).toEqual({ items: [] });
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });
  });

  describe('removeInterest', () => {
    it('deletes the single topic scoped to the caller', async () => {
      prisma.userTopic.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.removeInterest('user-1', 'design');

      expect(prisma.userTopic.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', topicName: 'design' },
      });
      expect(result).toEqual({ success: true });
    });
  });

  describe('exportAccountData (Stage 10 — real pipeline)', () => {
    it('takes the in-flight lock and emits account.export_requested', async () => {
      const result = await service.exportAccountData('user-1');

      expect(redis.set).toHaveBeenCalledWith('export:inflight:user-1', '1', 'EX', 3600, 'NX');
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'account.export_requested',
          entity_type: 'user',
          entity_id: 'user-1',
          actor_id: 'user-1',
        }),
      );
      expect(result.success).toBe(true);
    });

    it('does NOT emit a second event while an export is in flight', async () => {
      redis.set.mockResolvedValueOnce(null); // lock already held

      const result = await service.exportAccountData('user-1');

      expect(dispatcher.emit).not.toHaveBeenCalled();
      expect(result.pending).toBe(true);
    });
  });

  describe('requestAccountDeletion (Stage 10 — real purge scheduling)', () => {
    it('marks pending_deletion and schedules the purge job at +30d', async () => {
      prisma.user.update.mockResolvedValue({});
      const before = Date.now();

      const result = await service.requestAccountDeletion('user-1');

      const call = prisma.user.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'user-1' });
      expect(call.data.accountStatus).toBe('pending_deletion');
      expect(call.data.deletedAt).toBeInstanceOf(Date);

      expect(delayedJobs.scheduleAt).toHaveBeenCalledTimes(1);
      const [jobName, data, executeAt, jobId] = delayedJobs.scheduleAt.mock.calls[0];
      expect(jobName).toBe(ACCOUNT_PURGE_JOB);
      expect(data).toEqual({ userId: 'user-1' });
      expect(jobId).toBe(purgeJobId('user-1'));
      expect(jobId).not.toContain(':'); // BullMQ jobId rule
      const delta = (executeAt as Date).getTime() - before;
      expect(delta).toBeGreaterThanOrEqual(ACCOUNT_PURGE_DELAY_MS - 1000);
      expect(delta).toBeLessThanOrEqual(ACCOUNT_PURGE_DELAY_MS + 60_000);
      expect(result.success).toBe(true);
    });
  });

  describe('cancelAccountDeletion', () => {
    it('removes the delayed purge job and restores the account', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.cancelAccountDeletion('user-1');

      expect(delayedJobs.cancel).toHaveBeenCalledWith(purgeJobId('user-1'));
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1', accountStatus: 'pending_deletion' },
        data: { accountStatus: 'active', deletedAt: null },
      });
      expect(result.success).toBe(true);
    });

    it('cannot reactivate a purged account', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.cancelAccountDeletion('user-1')).rejects.toThrow(
        'Account deletion can no longer be cancelled.',
      );
      expect(delayedJobs.cancel).not.toHaveBeenCalled();
    });

    it('leaves a cancelled account active if Redis job removal fails', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
      delayedJobs.cancel.mockRejectedValue(new Error('queue unavailable'));
      await expect(service.cancelAccountDeletion('user-1')).resolves.toMatchObject({
        success: true,
      });
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { accountStatus: 'active', deletedAt: null },
        }),
      );
    });
  });

  it('keeps a durable deletion request when Redis enqueue fails', async () => {
    prisma.user.update.mockResolvedValue({});
    delayedJobs.scheduleAt.mockRejectedValue(new Error('queue unavailable'));
    await expect(service.requestAccountDeletion('user-1')).resolves.toMatchObject({
      success: true,
    });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accountStatus: 'pending_deletion' }),
      }),
    );
  });
});
