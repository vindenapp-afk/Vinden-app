import { BadRequestException } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

describe('OnboardingService', () => {
  let service: OnboardingService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  let communities: { join: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    communities = { join: jest.fn().mockResolvedValue({ status: 'joined' }) };
    service = new OnboardingService(prisma as any, dispatcher as any, communities as any);
  });

  describe('updateProfileBase', () => {
    it('throws BadRequestException when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.updateProfileBase('user-1', { firstName: 'Jane' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('generates a username when the user has none', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: null });
      prisma.user.update.mockImplementation(({ data }: any) => ({ id: 'user-1', ...data }));

      const result = await service.updateProfileBase('user-1', {
        firstName: 'Jane',
        lastName: 'Doe',
      } as any);

      const updateCall = prisma.user.update.mock.calls[0][0];
      expect(updateCall.data.username).toMatch(/^janedoe\d{4}$/);
      expect(result.user.username).toMatch(/^janedoe\d{4}$/);
    });

    it('keeps the existing username if already set', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: 'existinguser' });
      prisma.user.update.mockImplementation(({ data }: any) => ({ id: 'user-1', ...data }));

      await service.updateProfileBase('user-1', { firstName: 'Jane' } as any);

      const updateCall = prisma.user.update.mock.calls[0][0];
      expect(updateCall.data.username).toBe('existinguser');
    });

    it('advances onboardingStep to 1 and returns nextStep 2', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', username: 'jane' });
      prisma.user.update.mockImplementation(({ data }: any) => ({ id: 'user-1', ...data }));

      const result = await service.updateProfileBase('user-1', { firstName: 'Jane' } as any);

      expect(prisma.user.update.mock.calls[0][0].data.onboardingStep).toBe(1);
      expect(result.nextStep).toBe(2);
    });
  });

  describe('setRole', () => {
    it('upserts a founder role and promotes industry/stage', async () => {
      prisma.roleProfile.upsert.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({ id: 'user-1', onboardingStep: 2 });

      await service.setRole('user-1', {
        role: 'founder',
        industry: 'Tech',
        stage: 'MVP',
      } as any);

      const upsertCall = prisma.roleProfile.upsert.mock.calls[0][0];
      expect(upsertCall.create.industry).toBe('Tech');
      expect(upsertCall.create.stage).toBe('MVP');
      expect(upsertCall.create.experienceLevel).toBeUndefined();
      expect(upsertCall.create.primarySkill).toBeUndefined();
    });

    it('upserts a professional role and promotes industry/experienceLevel', async () => {
      prisma.roleProfile.upsert.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({ id: 'user-1', onboardingStep: 2 });

      await service.setRole('user-1', {
        role: 'professional',
        industry: 'Tech',
        experienceLevel: '1-3 years',
      } as any);

      const upsertCall = prisma.roleProfile.upsert.mock.calls[0][0];
      expect(upsertCall.create.industry).toBe('Tech');
      expect(upsertCall.create.experienceLevel).toBe('1-3 years');
      expect(upsertCall.create.stage).toBeUndefined();
    });

    it('upserts a freelancer role and promotes primarySkill only', async () => {
      prisma.roleProfile.upsert.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({ id: 'user-1', onboardingStep: 2 });

      await service.setRole('user-1', {
        role: 'freelancer',
        primarySkill: 'Design',
      } as any);

      const upsertCall = prisma.roleProfile.upsert.mock.calls[0][0];
      expect(upsertCall.create.primarySkill).toBe('Design');
      expect(upsertCall.create.industry).toBeUndefined();
    });

    it('promotes no columns for a student role', async () => {
      prisma.roleProfile.upsert.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({ id: 'user-1', onboardingStep: 2 });

      await service.setRole('user-1', { role: 'student', eduLevel: 'High School' } as any);

      const upsertCall = prisma.roleProfile.upsert.mock.calls[0][0];
      expect(upsertCall.create.industry).toBeUndefined();
      expect(upsertCall.create.primarySkill).toBeUndefined();
    });

    it('advances onboardingStep to 2 and returns nextStep 3 regardless of role', async () => {
      prisma.roleProfile.upsert.mockResolvedValue({});
      prisma.user.update.mockResolvedValue({ id: 'user-1', onboardingStep: 2 });

      const result = await service.setRole('user-1', {
        role: 'student',
        eduLevel: 'High School',
      } as any);

      expect(prisma.user.update.mock.calls[0][0].data.onboardingStep).toBe(2);
      expect(result.nextStep).toBe(3);
    });
  });

  describe('setInterests', () => {
    it('bulk-inserts topics with skipDuplicates and emits user.topics_set', async () => {
      prisma.userTopic.createMany.mockResolvedValue({ count: 3 });
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 3,
        roleProfiles: [{ role: 'founder' }],
      });

      await service.setInterests('user-1', { topics: ['a', 'b', 'c'] } as any);

      expect(prisma.userTopic.createMany).toHaveBeenCalledWith({
        data: [
          { userId: 'user-1', topicName: 'a' },
          { userId: 'user-1', topicName: 'b' },
          { userId: 'user-1', topicName: 'c' },
        ],
        skipDuplicates: true,
      });
      expect(dispatcher.emit).toHaveBeenCalledTimes(1);
      expect(dispatcher.emit.mock.calls[0][0].type).toBe('user.topics_set');
    });

    it('does not insert topics or emit an event when skipped', async () => {
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 3,
        roleProfiles: [{ role: 'founder' }],
      });

      await service.setInterests('user-1', { skipped: true } as any);

      expect(prisma.userTopic.createMany).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('routes a student directly past communities (nextStep 5)', async () => {
      prisma.userTopic.createMany.mockResolvedValue({ count: 3 });
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 3,
        roleProfiles: [{ role: 'student' }],
      });

      const result = await service.setInterests('user-1', { topics: ['a', 'b', 'c'] } as any);

      expect(result.nextStep).toBe(5);
    });

    it('routes a non-student role to communities (nextStep 4)', async () => {
      prisma.userTopic.createMany.mockResolvedValue({ count: 3 });
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 3,
        roleProfiles: [{ role: 'founder' }],
      });

      const result = await service.setInterests('user-1', { topics: ['a', 'b', 'c'] } as any);

      expect(result.nextStep).toBe(4);
    });
  });

  describe('setCommunities', () => {
    it('delegates each community join to the communities module', async () => {
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 4,
        roleProfiles: [{ role: 'founder' }],
      });

      await service.setCommunities('user-1', {
        communityIds: ['community-1', 'community-2'],
      } as any);

      expect(communities.join).toHaveBeenCalledTimes(2);
      expect(communities.join).toHaveBeenCalledWith('user-1', 'community-1');
      expect(communities.join).toHaveBeenCalledWith('user-1', 'community-2');
    });

    it('deduplicates repeated ids in the payload before joining (idempotent step)', async () => {
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 4,
        roleProfiles: [{ role: 'founder' }],
      });

      await service.setCommunities('user-1', {
        communityIds: ['community-1', 'community-1'],
      } as any);

      expect(communities.join).toHaveBeenCalledTimes(1);
    });

    it('advances onboardingStep to 4 and returns nextStep 5', async () => {
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        onboardingStep: 4,
        roleProfiles: [{ role: 'founder' }],
      });

      const result = await service.setCommunities('user-1', { communityIds: [] } as any);

      expect(prisma.user.update.mock.calls[0][0].data.onboardingStep).toBe(4);
      expect(result.nextStep).toBe(5);
    });
  });

  describe('completeOnboarding', () => {
    it('marks onboarding complete, activates the account, and emits onboarding.completed', async () => {
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        isOnboardingComplete: true,
        accountStatus: 'active',
      });

      const result = await service.completeOnboarding('user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { isOnboardingComplete: true, accountStatus: 'active' },
      });
      expect(dispatcher.emit).toHaveBeenCalledTimes(1);
      expect(dispatcher.emit.mock.calls[0][0].type).toBe('onboarding.completed');
      expect(result.nextStep).toBe('done');
    });
  });
});
