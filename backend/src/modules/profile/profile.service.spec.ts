import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { ProfileService } from './profile.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

describe('ProfileService', () => {
  let service: ProfileService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  let feed: { userProfileFeed: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    // Stage 9: ProfileService now embeds vouched-skill micro-references.
    const vouches = { vouchSummaryForUser: jest.fn().mockResolvedValue([]) };
    // Stage 10: the posts tab delegates to the author-filtered feed read model.
    feed = { userProfileFeed: jest.fn().mockResolvedValue({ items: [], nextCursor: undefined }) };
    service = new ProfileService(prisma as any, dispatcher as any, vouches as any, feed as any);
  });

  describe('getProfileByUsername', () => {
    it('throws NotFoundException when the profile does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getProfileByUsername('ghost', 'viewer-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it("returns connectionState 'none' when no connection row exists", async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: 'jane' });
      prisma.$queryRaw.mockResolvedValue([]);

      const result = await service.getProfileByUsername('jane', 'viewer-1');

      expect(result.connectionState).toBe('none');
      expect(result.user.username).toBe('jane');
    });

    it('never selects account-private columns', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: 'jane' });
      prisma.$queryRaw.mockResolvedValue([]);

      await service.getProfileByUsername('jane', 'viewer-1');

      const select = prisma.user.findUnique.mock.calls[0][0].select;
      expect(select).toBeDefined();
      for (const column of ['authSubject', 'primaryEmail', 'accountStatus', 'lastActiveAt']) {
        expect(select[column]).toBeUndefined();
      }
    });

    it('returns the connectionState from the bidirectional lookup', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: 'jane' });
      prisma.$queryRaw.mockResolvedValue([{ state: 'accepted' }]);

      const result = await service.getProfileByUsername('jane', 'viewer-1');

      expect(result.connectionState).toBe('accepted');
    });

    describe('blocks', () => {
      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue({ id: 'owner-1', username: 'jane' });
      });

      it('hides the profile from a viewer the owner has blocked', async () => {
        prisma.$queryRaw.mockResolvedValue([{ state: 'blocked', requested_by: 'owner-1' }]);

        await expect(service.getProfileByUsername('jane', 'viewer-1')).rejects.toThrow(
          NotFoundException,
        );
      });

      it('lets the blocker still open the profile they blocked', async () => {
        prisma.$queryRaw.mockResolvedValue([{ state: 'blocked', requested_by: 'viewer-1' }]);

        const result = await service.getProfileByUsername('jane', 'viewer-1');

        expect(result.connectionState).toBe('blocked');
      });
    });

    // Settings · Privacy & Visibility — the toggles must actually redact, not
    // just persist. Redaction happens post-query so one code path serves both
    // the owner and other viewers.
    describe('privacy redaction', () => {
      const fullProfile = () => ({
        id: 'user-1',
        username: 'jane',
        location: 'Mumbai',
        experiences: [{ jobTitle: 'Eng' }],
        educations: [{ institution: 'IIT' }],
      });

      it('redacts location/school/companies the owner has hidden', async () => {
        prisma.user.findUnique.mockResolvedValue(fullProfile());
        prisma.$queryRaw.mockResolvedValue([]);
        prisma.userPrivacySettings.findUnique.mockResolvedValue({
          showLocation: false,
          showSchool: false,
          showCompanies: false,
        });

        const result = await service.getProfileByUsername('jane', 'viewer-1');

        expect(result.user.location).toBeNull();
        expect(result.user.educations).toEqual([]);
        expect(result.user.experiences).toEqual([]);
      });

      it('never redacts the profile from its own owner', async () => {
        prisma.user.findUnique.mockResolvedValue(fullProfile());
        prisma.$queryRaw.mockResolvedValue([]);
        prisma.userPrivacySettings.findUnique.mockResolvedValue({
          showLocation: false,
          showSchool: false,
          showCompanies: false,
        });

        const result = await service.getProfileByUsername('jane', 'user-1');

        expect(result.user.location).toBe('Mumbai');
        expect(result.user.educations).toHaveLength(1);
        // Owner short-circuits before the privacy lookup runs at all.
        expect(prisma.userPrivacySettings.findUnique).not.toHaveBeenCalled();
      });

      it('shows everything when the user has no privacy row', async () => {
        prisma.user.findUnique.mockResolvedValue(fullProfile());
        prisma.$queryRaw.mockResolvedValue([]);
        prisma.userPrivacySettings.findUnique.mockResolvedValue(null);

        const result = await service.getProfileByUsername('jane', 'viewer-1');

        expect(result.user.location).toBe('Mumbai');
        expect(result.user.experiences).toHaveLength(1);
      });

      it('redacts only the fields toggled off', async () => {
        prisma.user.findUnique.mockResolvedValue(fullProfile());
        prisma.$queryRaw.mockResolvedValue([]);
        prisma.userPrivacySettings.findUnique.mockResolvedValue({
          showLocation: true,
          showSchool: false,
          showCompanies: true,
        });

        const result = await service.getProfileByUsername('jane', 'viewer-1');

        expect(result.user.location).toBe('Mumbai');
        expect(result.user.educations).toEqual([]);
        expect(result.user.experiences).toHaveLength(1);
      });
    });
  });

  describe('getTimelineActivities', () => {
    it('throws NotFoundException when the profile does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getTimelineActivities('ghost', 'viewer-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns no nextCursor when results fit within a page', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      prisma.activityLog.findMany.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);

      const result = await service.getTimelineActivities('jane', 'user-1');

      expect(result.activities_log).toHaveLength(2);
      expect(result.nextCursor).toBeUndefined();
    });

    it('pops the extra row and sets nextCursor when results overflow a page', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      const items = Array.from({ length: 21 }, (_, i) => ({ id: `a${i}` }));
      prisma.activityLog.findMany.mockResolvedValue(items);

      const result = await service.getTimelineActivities('jane', 'user-1');

      expect(result.activities_log).toHaveLength(20);
      expect(result.nextCursor).toBe('a20');
    });
  });

  describe('getTimelineActivities — privacy', () => {
    const OWNER = 'owner-1';
    const VIEWER = 'viewer-1';

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ id: OWNER });
      prisma.activityLog.findMany.mockResolvedValue([{ id: 'a1' }]);
      prisma.$queryRaw.mockResolvedValue([]); // no block, not connected, no shared community
    });

    it('404s for a viewer the owner has blocked', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([{ requested_by: OWNER }]);

      await expect(service.getTimelineActivities('jane', VIEWER)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.activityLog.findMany).not.toHaveBeenCalled();
    });

    it('returns an empty page (not an error) when postsVisibility excludes the viewer', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue({
        postsVisibility: 'connections',
        communityVisibility: 'everyone',
      });
      // blocked? no; then connected=false, shared=false for the audience check
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ connected: false, shared: false }]);

      const result = await service.getTimelineActivities('jane', VIEWER);

      expect(result).toEqual({ activities_log: [], nextCursor: undefined });
      expect(prisma.activityLog.findMany).not.toHaveBeenCalled();
    });

    it('lets a connected viewer through', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue({
        postsVisibility: 'connections',
        communityVisibility: 'everyone',
      });
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ connected: true, shared: false }]);

      const result = await service.getTimelineActivities('jane', VIEWER);

      expect(result.activities_log).toHaveLength(1);
    });

    it('hides community activity when communityVisibility is no_one', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue({
        postsVisibility: 'everyone',
        communityVisibility: 'no_one',
      });

      await service.getTimelineActivities('jane', VIEWER);

      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: OWNER,
            NOT: { activityType: { startsWith: 'community.' } },
          },
        }),
      );
    });

    it('never restricts the owner viewing their own timeline', async () => {
      prisma.userPrivacySettings.findUnique.mockResolvedValue({
        postsVisibility: 'connections',
        communityVisibility: 'no_one',
      });

      const result = await service.getTimelineActivities('jane', OWNER);

      expect(result.activities_log).toHaveLength(1);
      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: OWNER } }),
      );
    });
  });

  describe('getUserPosts', () => {
    it('throws NotFoundException when the profile does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getUserPosts('ghost', 'viewer-1', { limit: 20 } as any)).rejects.toThrow(
        NotFoundException,
      );
      expect(feed.userProfileFeed).not.toHaveBeenCalled();
    });

    it('resolves the username to an id and delegates to the author-filtered feed', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      const page = { items: [{ id: 'p1' }], nextCursor: 'cur' };
      feed.userProfileFeed.mockResolvedValue(page);

      const query = { limit: 10, cursor: 'c0' } as any;
      const result = await service.getUserPosts('jane', 'viewer-1', query);

      expect(feed.userProfileFeed).toHaveBeenCalledWith('viewer-1', 'user-1', query);
      expect(result).toBe(page);
    });
  });

  describe('updateProfile', () => {
    it('persists name changes to the authenticated user and emits the profile event', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      prisma.user.update.mockResolvedValue({ id: 'user-1', firstName: 'Ada', lastName: '' });
      await service.updateProfile('user-1', { firstName: 'Ada', lastName: '' });
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: expect.objectContaining({ firstName: 'Ada', lastName: '' }),
        }),
      );
      expect(dispatcher.emit.mock.calls[0][0].type).toBe('profile.updated');
    });
    it('throws NotFoundException when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.updateProfile('user-1', { headline: 'hi' } as any)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('updates the profile and emits profile.updated', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      prisma.user.update.mockResolvedValue({ id: 'user-1', headline: 'hi' });

      const result = await service.updateProfile('user-1', { headline: 'hi' } as any);

      expect(result.headline).toBe('hi');
      expect(dispatcher.emit).toHaveBeenCalledTimes(1);
      expect(dispatcher.emit.mock.calls[0][0].type).toBe('profile.updated');
    });
  });

  describe('addExperience', () => {
    it('throws BadRequestException at the 50-experience cap', async () => {
      prisma.userExperience.count.mockResolvedValue(50);

      await expect(
        service.addExperience('user-1', { jobTitle: 'Engineer' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates the experience and emits experience.added', async () => {
      prisma.userExperience.count.mockResolvedValue(0);
      prisma.userExperience.create.mockResolvedValue({ id: 'exp-1', jobTitle: 'Engineer' });

      const result = await service.addExperience('user-1', { jobTitle: 'Engineer' } as any);

      expect(result.id).toBe('exp-1');
      expect(dispatcher.emit).toHaveBeenCalledTimes(1);
      expect(dispatcher.emit.mock.calls[0][0].type).toBe('experience.added');
    });
  });

  describe('deleteExperience', () => {
    it('deletes by id scoped to the owning user', async () => {
      prisma.userExperience.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.deleteExperience('user-1', 'exp-1');

      expect(prisma.userExperience.deleteMany).toHaveBeenCalledWith({
        where: { id: 'exp-1', userId: 'user-1' },
      });
      expect(result).toEqual({ success: true });
    });
  });

  describe('addEducation', () => {
    it('throws BadRequestException at the 20-education cap', async () => {
      prisma.userEducation.count.mockResolvedValue(20);

      await expect(
        service.addEducation('user-1', { institution: 'Hatch U' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates the education without emitting a domain event', async () => {
      prisma.userEducation.count.mockResolvedValue(0);
      prisma.userEducation.create.mockResolvedValue({ id: 'edu-1', institution: 'Hatch U' });

      const result = await service.addEducation('user-1', { institution: 'Hatch U' } as any);

      expect(result.id).toBe('edu-1');
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });
  });

  describe('deleteEducation', () => {
    it('deletes by id scoped to the owning user', async () => {
      prisma.userEducation.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.deleteEducation('user-1', 'edu-1');

      expect(prisma.userEducation.deleteMany).toHaveBeenCalledWith({
        where: { id: 'edu-1', userId: 'user-1' },
      });
      expect(result).toEqual({ success: true });
    });
  });

  describe('addSkill', () => {
    it('throws ConflictException when the skill already exists', async () => {
      prisma.userSkill.findUnique.mockResolvedValue({ userId: 'user-1', skill: 'Rust' });

      await expect(service.addSkill('user-1', { skill: 'Rust' } as any)).rejects.toThrow(
        ConflictException,
      );
    });

    it('throws BadRequestException at the 50-skill cap', async () => {
      prisma.userSkill.findUnique.mockResolvedValue(null);
      prisma.userSkill.count.mockResolvedValue(50);

      await expect(service.addSkill('user-1', { skill: 'Rust' } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('creates the skill when under the cap and not a duplicate', async () => {
      prisma.userSkill.findUnique.mockResolvedValue(null);
      prisma.userSkill.count.mockResolvedValue(1);
      prisma.userSkill.create.mockResolvedValue({ userId: 'user-1', skill: 'Rust' });

      const result = await service.addSkill('user-1', { skill: 'Rust' } as any);

      expect(result.skill).toBe('Rust');
    });
  });

  describe('deleteSkill', () => {
    it('deletes by skill scoped to the owning user', async () => {
      prisma.userSkill.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.deleteSkill('user-1', 'Rust');

      expect(prisma.userSkill.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', skill: 'Rust' },
      });
      expect(result).toEqual({ success: true });
    });
  });

  describe('addSocialLink', () => {
    it('throws BadRequestException at the 10-link cap', async () => {
      prisma.userSocialLink.count.mockResolvedValue(10);

      await expect(
        service.addSocialLink('user-1', { platform: 'github', url: 'https://x.com' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates the social link when under the cap', async () => {
      prisma.userSocialLink.count.mockResolvedValue(0);
      prisma.userSocialLink.create.mockResolvedValue({ platform: 'github', url: 'https://x.com' });

      const result = await service.addSocialLink('user-1', {
        platform: 'github',
        url: 'https://x.com',
      } as any);

      expect(result.platform).toBe('github');
    });

    it('translates a P2002 unique-constraint violation into ConflictException', async () => {
      prisma.userSocialLink.count.mockResolvedValue(0);
      prisma.userSocialLink.create.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.addSocialLink('user-1', { platform: 'github', url: 'https://x.com' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('rethrows unrelated database errors', async () => {
      prisma.userSocialLink.count.mockResolvedValue(0);
      const dbError = new Error('connection lost');
      prisma.userSocialLink.create.mockRejectedValue(dbError);

      await expect(
        service.addSocialLink('user-1', { platform: 'github', url: 'https://x.com' } as any),
      ).rejects.toThrow(dbError);
    });
  });

  describe('deleteSocialLink', () => {
    it('deletes by platform scoped to the owning user', async () => {
      prisma.userSocialLink.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.deleteSocialLink('user-1', 'github');

      expect(prisma.userSocialLink.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', platform: 'github' },
      });
      expect(result).toEqual({ success: true });
    });
  });
});
