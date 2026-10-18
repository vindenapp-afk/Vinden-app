import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { viewerWithinAudience } from '../../lib/privacy/audience';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { VouchesService } from '../works';
import { FeedService } from '../feed';
import {
  UpdateProfileDto,
  UserExperienceDto,
  UserEducationDto,
  UserSkillDto,
  UserSocialLinkDto,
  ProfilePostsQueryDto,
} from './schemas/profile.schema';

/** Stage 9 — how many per-skill micro-references embed in the profile detail. */
const PROFILE_VOUCHED_SKILLS_LIMIT = 5;

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly vouches: VouchesService,
    private readonly feed: FeedService,
  ) {}

  async getProfileByUsername(username: string, viewerUserId: string) {
    // Explicit select — the profile is public to any signed-in viewer, so the
    // account-private columns (authSubject, primaryEmail, accountStatus, onboarding
    // state, lastActiveAt) must never ride along on the row.
    const user = await this.prisma.user.findUnique({
      where: { username, deletedAt: null },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        coverImageUrl: true,
        headline: true,
        pronouns: true,
        location: true,
        aboutMe: true,
        isVerified: true,
        isHatchPro: true,
        isCampusRep: true,
        connectionCount: true,
        createdAt: true,
        experiences: { orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] },
        educations: { orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] },
        skills: true,
        socialLinks: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Profile not found');
    }

    // Determine connection state
    const connectionQuery = await this.prisma.$queryRaw<any[]>`
      SELECT state, requested_by FROM user_connections
      WHERE (user_id = ${viewerUserId}::uuid AND connection_id = ${user.id}::uuid)
         OR (user_id = ${user.id}::uuid AND connection_id = ${viewerUserId}::uuid)
      LIMIT 1;
    `;
    const connectionState = connectionQuery.length > 0 ? connectionQuery[0].state : 'none';
    // A user who has been blocked must not be able to open the blocker's profile
    // (the blocker keeps access, e.g. to review or lift the block). The post
    // read path already refuses blocked viewers; this makes the profile agree.
    if (connectionState === 'blocked' && connectionQuery[0].requested_by !== viewerUserId) {
      throw new NotFoundException('Profile not found');
    }

    // Stage 9 — the recruiter-facing trust line: top per-skill micro-references.
    const vouchedSkills = await this.vouches.vouchSummaryForUser(
      user.id,
      PROFILE_VOUCHED_SKILLS_LIMIT,
    );

    // Settings · Privacy & Visibility. Owners always see their own full profile;
    // for everyone else the owner's showOnProfile toggles redact fields here,
    // after the query, so one code path serves both. No row ⇒ defaults.
    const visible = await this.applyProfileVisibility(user, viewerUserId);

    return { user: visible, connectionState, vouchedSkills };
  }

  /**
   * Redacts the profile fields the owner has hidden. Returns the row untouched
   * for the owner themselves. `location`/`educations`/`companies` are the three
   * toggles that map onto data this endpoint actually returns; email and phone
   * are never selected here at all, so their toggles need no enforcement.
   */
  private async applyProfileVisibility<
    T extends {
      id: string;
      location: string | null;
      experiences: unknown[];
      educations: unknown[];
    },
  >(user: T, viewerUserId: string): Promise<T> {
    if (user.id === viewerUserId) return user;

    const privacy = await this.prisma.userPrivacySettings.findUnique({
      where: { userId: user.id },
      select: { showLocation: true, showSchool: true, showCompanies: true },
    });
    if (!privacy) return user; // defaults are all-visible for these three

    return {
      ...user,
      location: privacy.showLocation ? user.location : null,
      educations: privacy.showSchool ? user.educations : [],
      experiences: privacy.showCompanies ? user.experiences : [],
    };
  }

  /**
   * Stage 8 (WS6.2) — public-profile snapshot for the recruiter's applicant
   * detail. Only public profile data (no new exposure — §15.2 gates access to
   * the application; the résumé is the one private artifact, served separately).
   * Returns null when the account is deleted ("Profile unavailable").
   */
  async getApplicantSnapshot(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        headline: true,
        location: true,
        aboutMe: true,
        avatarUrl: true,
        connectionCount: true,
        experiences: {
          orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
          take: 3,
          select: {
            jobTitle: true,
            company: true,
            employmentType: true,
            startDate: true,
            endDate: true,
            isCurrent: true,
          },
        },
        educations: {
          orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
          take: 3,
          select: { institution: true, degree: true, course: true, startDate: true, endDate: true },
        },
        skills: { select: { skill: true } },
        socialLinks: { select: { platform: true, url: true } },
      },
    });
    if (!user) return null;

    const portfolios = await this.prisma.portfolio.findMany({
      where: { post: { authorId: userId, status: 'published', deletedAt: null } },
      select: {
        postId: true,
        title: true,
        shortDescription: true,
        workType: true,
      },
    });

    return {
      userId: user.id,
      name: [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null,
      headline: user.headline,
      location: user.location,
      about: user.aboutMe,
      avatarUrl: user.avatarUrl,
      connectionCount: user.connectionCount,
      experiences: user.experiences,
      educations: user.educations,
      skills: user.skills.map((s) => s.skill),
      socialLinks: user.socialLinks,
      portfolios,
    };
  }

  /**
   * Stage 10 — the profile "posts" tab: the user's own published content (posts +
   * works + articles + events + job cards) as home-feed cards. Resolves the
   * username to an id, then delegates to the author-filtered feed read model,
   * which applies the shared visibility predicate against the viewer (a
   * non-connection recruiter sees only `everyone` content; the author sees all
   * of their own).
   */
  async getUserPosts(username: string, viewerUserId: string, query: ProfilePostsQueryDto) {
    const user = await this.prisma.user.findUnique({
      where: { username, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Profile not found');
    return this.feed.userProfileFeed(viewerUserId, user.id, query);
  }

  async getTimelineActivities(username: string, viewerUserId: string, cursor?: string) {
    const user = await this.prisma.user.findUnique({
      where: { username, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Profile not found');

    // The timeline discloses what the owner published, joined and connected to,
    // so it follows the same rules as the profile itself: a blocked viewer gets
    // 404, and the owner's privacy settings decide who sees what.
    let hideCommunityActivity = false;
    if (user.id !== viewerUserId) {
      const blocked = await this.prisma.$queryRaw<{ requested_by: string }[]>`
        SELECT requested_by FROM user_connections
        WHERE state = 'blocked'
          AND ((user_id = ${viewerUserId}::uuid AND connection_id = ${user.id}::uuid)
            OR (user_id = ${user.id}::uuid AND connection_id = ${viewerUserId}::uuid))
        LIMIT 1`;
      if (blocked.length > 0 && blocked[0].requested_by !== viewerUserId) {
        throw new NotFoundException('Profile not found');
      }

      const privacy = await this.prisma.userPrivacySettings.findUnique({
        where: { userId: user.id },
        select: { postsVisibility: true, communityVisibility: true },
      });
      if (privacy) {
        const [seesPosts, seesCommunities] = await Promise.all([
          viewerWithinAudience(this.prisma, user.id, viewerUserId, privacy.postsVisibility),
          viewerWithinAudience(this.prisma, user.id, viewerUserId, privacy.communityVisibility),
        ]);
        // Restricted: answer with an empty page, not an error, so the response
        // does not reveal which setting applied.
        if (!seesPosts) return { activities_log: [], nextCursor: undefined };
        hideCommunityActivity = !seesCommunities;
      }
    }

    const take = 20;
    const activities = await this.prisma.activityLog.findMany({
      where: {
        userId: user.id,
        ...(hideCommunityActivity ? { NOT: { activityType: { startsWith: 'community.' } } } : {}),
      },
      take: take + 1,
      cursor: cursor ? { id: cursor } : undefined,
      // id breaks createdAt ties so the id cursor never skips or repeats a row.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    let nextCursor: string | undefined = undefined;
    if (activities.length > take) {
      const nextItem = activities.pop();
      nextCursor = nextItem?.id;
    }

    return { activities_log: activities, nextCursor };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('User not found');

    // Resolve a new avatar from an owned, ready MediaAsset (or an explicit url).
    let avatarUrl = data.avatarUrl;
    if (data.avatarMediaId) {
      const asset = await this.prisma.mediaAsset.findUnique({
        where: { id: data.avatarMediaId },
        select: { ownerUserId: true, cdnUrl: true, status: true },
      });
      if (!asset || asset.ownerUserId !== userId) {
        throw new NotFoundException('Avatar media not found or not owned by you');
      }
      if (asset.status !== 'ready') {
        throw new BadRequestException('Avatar upload is not ready');
      }
      avatarUrl = asset.cdnUrl ?? avatarUrl;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        headline: data.headline,
        pronouns: data.pronouns,
        location: data.location,
        aboutMe: data.aboutMe,
        coverImageUrl: data.coverImageUrl,
        ...(avatarUrl ? { avatarUrl } : {}),
      },
    });

    const event = createDomainEvent('profile.updated', 'User', userId, userId, {});
    await this.dispatcher.emit(event);

    return updated;
  }

  // Sub-resource CRUD

  async addExperience(userId: string, data: UserExperienceDto) {
    const count = await this.prisma.userExperience.count({ where: { userId } });
    if (count >= 50) throw new BadRequestException('Maximum of 50 experiences allowed');

    const experience = await this.prisma.userExperience.create({
      data: {
        id: generateId(),
        userId,
        ...data,
      },
    });

    const event = createDomainEvent(
      'experience.added',
      'UserExperience',
      experience.id,
      userId,
      {},
    );
    await this.dispatcher.emit(event);

    return experience;
  }

  async deleteExperience(userId: string, id: string) {
    await this.prisma.userExperience.deleteMany({
      where: { id, userId },
    });
    return { success: true };
  }

  async addEducation(userId: string, data: UserEducationDto) {
    const count = await this.prisma.userEducation.count({ where: { userId } });
    if (count >= 20) throw new BadRequestException('Maximum of 20 educations allowed');

    const education = await this.prisma.userEducation.create({
      data: {
        id: generateId(),
        userId,
        ...data,
      },
    });
    return education;
  }

  async deleteEducation(userId: string, id: string) {
    await this.prisma.userEducation.deleteMany({
      where: { id, userId },
    });
    return { success: true };
  }

  async addSkill(userId: string, data: UserSkillDto) {
    const existing = await this.prisma.userSkill.findUnique({
      where: { userId_skill: { userId, skill: data.skill } },
    });
    if (existing) {
      throw new ConflictException('Skill already exists');
    }

    const count = await this.prisma.userSkill.count({ where: { userId } });
    if (count >= 50) throw new BadRequestException('Maximum of 50 skills allowed');

    const skill = await this.prisma.userSkill.create({
      data: { userId, skill: data.skill },
    });
    return skill;
  }

  async deleteSkill(userId: string, skill: string) {
    await this.prisma.userSkill.deleteMany({
      where: { userId, skill },
    });
    return { success: true };
  }

  async addSocialLink(userId: string, data: UserSocialLinkDto) {
    const count = await this.prisma.userSocialLink.count({ where: { userId } });
    if (count >= 10) throw new BadRequestException('Maximum of 10 social links allowed');

    // uniqueness is handled by DB constraints, but we can catch it
    try {
      const socialLink = await this.prisma.userSocialLink.create({
        data: {
          userId,
          platform: data.platform,
          url: data.url,
        },
      });
      return socialLink;
    } catch (err: any) {
      if (err.code === 'P2002') {
        throw new ConflictException('Social link already exists for this platform or URL');
      }
      throw err;
    }
  }

  async deleteSocialLink(userId: string, platform: string) {
    await this.prisma.userSocialLink.deleteMany({
      where: { userId, platform },
    });
    return { success: true };
  }
}
