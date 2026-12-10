import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { Role } from '@prisma/client';
import { CommunitiesService } from '../communities';
import { ProfileBaseDto, RoleDto, InterestsDto, CommunitiesDto } from './schemas/onboarding.schema';

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly communities: CommunitiesService,
  ) {}

  private getNextStep(role?: Role | null, currentStep: number = 0): number {
    // 1=Profile, 2=Role, 3=Interests, 4=Communities
    if (currentStep === 1) return 2;
    if (currentStep === 2) return 3;
    if (currentStep === 3) {
      return role === 'student' ? 5 : 4; // Student skips communities (goes to complete)
    }
    if (currentStep === 4) return 5;
    return 1;
  }

  async updateProfileBase(userId: string, data: ProfileBaseDto) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new BadRequestException('User not found');

      const avatarUrl = data.avatarUrl; // We can integrate MediaAsset resolution here if needed

      // Auto-generate username if absent
      let username = user.username;
      if (!username) {
        const base = `${data.firstName}${data.lastName || ''}`
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        const suffix = Math.floor(1000 + Math.random() * 9000);
        username = `${base}${suffix}`;
      }

      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          avatarUrl,
          username,
          onboardingStep: 1, // advanced
        },
      });

      return { nextStep: this.getNextStep(null, 1), user: updated };
    });
  }

  async setRole(userId: string, data: RoleDto) {
    return this.prisma.$transaction(async (tx) => {
      // Upsert role profile
      const rolePayload = data as any;
      const roleId = generateId();

      // Map Role string to enum
      const roleEnum = data.role as Role;

      let industry, stage, experienceLevel, primarySkill;
      if (roleEnum === 'founder') {
        industry = rolePayload.industry;
        stage = rolePayload.stage;
      } else if (roleEnum === 'professional') {
        industry = rolePayload.industry;
        experienceLevel = rolePayload.experienceLevel;
      } else if (roleEnum === 'freelancer') {
        primarySkill = rolePayload.primarySkill;
      }

      await tx.roleProfile.upsert({
        where: {
          userId_role: { userId, role: roleEnum },
        },
        create: {
          id: roleId,
          userId,
          role: roleEnum,
          data: rolePayload,
          industry,
          stage,
          experienceLevel,
          primarySkill,
        },
        update: {
          data: rolePayload,
          industry,
          stage,
          experienceLevel,
          primarySkill,
        },
      });

      const updated = await tx.user.update({
        where: { id: userId },
        data: { onboardingStep: 2 },
      });

      return { nextStep: this.getNextStep(roleEnum, 2), user: updated };
    });
  }

  async setInterests(userId: string, data: InterestsDto) {
    return this.prisma.$transaction(async (tx) => {
      if (!data.skipped && data.topics) {
        const topicData = data.topics.map((topicName) => ({
          userId,
          topicName,
        }));
        await tx.userTopic.createMany({
          data: topicData,
          skipDuplicates: true,
        });
      }

      const user = await tx.user.update({
        where: { id: userId },
        data: { onboardingStep: 3 },
        include: { roleProfiles: true },
      });

      const role = user.roleProfiles[0]?.role;

      if (!data.skipped && data.topics) {
        const event = createDomainEvent('user.topics_set', 'User', userId, userId, {
          topics: data.topics,
        });
        await this.dispatcher.emit(event);
      }

      return { nextStep: this.getNextStep(role, 3), user };
    });
  }

  async setCommunities(userId: string, data: CommunitiesDto) {
    // Deduplicate ids up-front: a resume-safe step can re-submit the same
    // payload. The community module owns the join (idempotent membership +
    // member_count increment + post-commit `community.joined` emit), so
    // onboarding no longer duplicates that logic — one owner for the tables.
    const communityIds = [...new Set(data.communityIds)];
    for (const communityId of communityIds) {
      try {
        await this.communities.join(userId, communityId);
      } catch {
        // Community may not exist (e.g. deleted between render and submit,
        // or mock IDs during early development). Skip gracefully — don't
        // block onboarding completion over a missing community.
      }
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { onboardingStep: 4 },
      include: { roleProfiles: true },
    });

    const role = user.roleProfiles[0]?.role;
    return { nextStep: this.getNextStep(role, 4), user };
  }

  async completeOnboarding(userId: string) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        isOnboardingComplete: true,
        accountStatus: 'active',
      },
    });

    const event = createDomainEvent('onboarding.completed', 'User', userId, userId, {});
    await this.dispatcher.emit(event);

    return { nextStep: 'done', user: updated };
  }
}
