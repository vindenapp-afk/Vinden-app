import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const profileBaseSchema = z.object({
  firstName: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[A-Za-z\s]+$/),
  lastName: z
    .string()
    .max(50)
    .regex(/^[A-Za-z\s]+$/)
    .optional(),
  avatarMediaId: z.string().uuid().optional(),
  avatarUrl: z.string().url().optional(),
});
export class ProfileBaseDto extends createZodDto(profileBaseSchema) {}

const studentRoleSchema = z
  .object({
    role: z.literal('student'),
    eduLevel: z.enum(['Graduate', 'Undergraduate', 'High School']),
    field: z.string().optional(),
    year: z.string().optional(),
    degree: z.string().optional(),
    collegeEmail: z.string().email().optional(),
  })
  .refine(
    (data) => {
      if (['Graduate', 'Undergraduate'].includes(data.eduLevel)) {
        return !!data.field && !!data.year && !!data.degree;
      }
      return true;
    },
    { message: 'College variants require field, year, and degree' },
  );

const founderRoleSchema = z.object({
  role: z.literal('founder'),
  startupName: z.string().min(1),
  industry: z.string(),
  stage: z.string(),
  teamSize: z.string(),
  fundingStage: z.string(),
  website: z.string().url().optional(),
});

const professionalRoleSchema = z.object({
  role: z.literal('professional'),
  jobTitle: z.string().min(1),
  industry: z.string(),
  experienceLevel: z.string(),
  employmentType: z.string(),
  careerGoals: z.array(z.string()).max(5),
});

const freelancerRoleSchema = z
  .object({
    role: z.literal('freelancer'),
    primarySkill: z.string().min(1),
    category: z.string(),
    freelanceType: z.string(),
    minRate: z.number().min(0).optional(),
    maxRate: z.number().min(0).optional(),
    portfolioUrl: z.string().url().optional(),
  })
  .refine(
    (data) => {
      if (data.minRate !== undefined && data.maxRate !== undefined) {
        return data.minRate <= data.maxRate;
      }
      return true;
    },
    { message: 'minRate must be <= maxRate' },
  );

export const roleSchema = z.discriminatedUnion('role', [
  studentRoleSchema,
  founderRoleSchema,
  professionalRoleSchema,
  freelancerRoleSchema,
]);
export class RoleDto extends createZodDto(roleSchema as any) {}

export const interestsSchema = z
  .object({
    topics: z.array(z.string()).min(3).optional(),
    skipped: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (!data.skipped) {
        return data.topics && data.topics.length >= 3;
      }
      return true;
    },
    { message: 'Must provide at least 3 topics unless skipped' },
  );
export class InterestsDto extends createZodDto(interestsSchema) {}

export const communitiesSchema = z.object({
  communityIds: z.array(z.string().uuid()),
});
export class CommunitiesDto extends createZodDto(communitiesSchema) {}
