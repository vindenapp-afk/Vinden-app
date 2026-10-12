import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  headline: z.string().max(100).optional(),
  pronouns: z.string().max(50).optional(),
  location: z.string().max(100).optional(),
  aboutMe: z.string().max(1500).optional(),
  coverImageUrl: z.string().url().optional(),
  // Avatar edit: prefer avatarMediaId (server resolves the trusted cdnUrl from the
  // owned MediaAsset). avatarUrl is accepted as a fallback.
  avatarMediaId: z.string().uuid().optional(),
  avatarUrl: z.string().url().optional(),
});
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}

export const userExperienceSchema = z
  .object({
    jobTitle: z.string().min(1).max(100),
    company: z.string().max(100).optional(),
    employmentType: z
      .enum(['full_time', 'part_time', 'contract', 'internship', 'freelance'])
      .optional(),
    startDate: z.string().datetime().optional(), // Or parse as Date
    endDate: z.string().datetime().optional(),
    isCurrent: z.boolean().default(false),
    location: z.string().max(100).optional(),
    workMode: z.enum(['onsite', 'hybrid', 'remote']).optional(),
    description: z.string().max(1000).optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate && new Date(data.startDate) > new Date(data.endDate)) {
        return false;
      }
      return true;
    },
    { message: 'endDate must be after startDate' },
  );
export class UserExperienceDto extends createZodDto(userExperienceSchema) {}

export const userEducationSchema = z
  .object({
    institution: z.string().min(1).max(100),
    degree: z.string().max(100).optional(),
    course: z.string().max(100).optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
    isCurrent: z.boolean().default(false),
    description: z.string().max(1000).optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate && new Date(data.startDate) > new Date(data.endDate)) {
        return false;
      }
      return true;
    },
    { message: 'endDate must be after startDate' },
  );
export class UserEducationDto extends createZodDto(userEducationSchema) {}

export const userSkillSchema = z.object({
  skill: z.string().min(1).max(50),
});
export class UserSkillDto extends createZodDto(userSkillSchema) {}

export const userSocialLinkSchema = z.object({
  platform: z.string().min(1).max(50),
  url: z.string().url(),
});
export class UserSocialLinkDto extends createZodDto(userSocialLinkSchema) {}

/**
 * Stage 10 — profile "posts" tab query. Cursor pagination only; the cursor is an
 * opaque base64url `created_at|id` keyset decoded inside FeedService. Declared
 * locally (rather than importing feed's HomeFeedQueryDto) to keep the module
 * boundary — feed's barrel exports the service, not its schemas.
 */
export const profilePostsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
});
export class ProfilePostsQueryDto extends createZodDto(profilePostsQuerySchema) {}
