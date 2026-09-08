import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const visibility = z.enum(['public', 'private']);
const postingAccess = z.enum(['everyone', 'approved', 'admins']);
const featureAccess = z.enum(['everyone', 'admins']);
const assignableRole = z.enum(['admin', 'moderator', 'analyst', 'member']);

const nameField = z.string().trim().min(1).max(120);
const descriptionField = z.string().trim().max(1500).optional();
const categoryField = z.string().trim().max(60).optional();
const tagField = z.string().trim().min(1).max(40);
const guidelineText = z.string().trim().min(1).max(300);

export const createCommunitySchema = z.object({
  name: nameField,
  description: descriptionField,
  category: categoryField,
  visibility: visibility.default('public'),
  postingAccess: postingAccess.default('everyone'),
  profileMediaId: z.string().uuid().optional(),
  coverMediaId: z.string().uuid().optional(),
  eventsEnabled: z.boolean().optional(),
  eventAccess: featureAccess.optional(),
  discussionsEnabled: z.boolean().optional(),
  discussionAccess: featureAccess.optional(),
  tags: z.array(tagField).max(10).optional(),
  guidelines: z.array(guidelineText).max(10).optional(),
  roleAssignments: z
    .array(z.object({ userId: z.string().uuid(), role: assignableRole }))
    .max(45) // 5 admin + 15 mod + 25 analyst headroom
    .optional(),
  inviteeIds: z.array(z.string().uuid()).max(20).optional(),
});
export class CreateCommunityDto extends createZodDto(createCommunitySchema) {}

export const updateCommunitySchema = z
  .object({
    name: nameField.optional(),
    description: descriptionField,
    category: categoryField,
    visibility: visibility.optional(),
    postingAccess: postingAccess.optional(),
    profileMediaId: z.string().uuid().nullable().optional(),
    coverMediaId: z.string().uuid().nullable().optional(),
    eventsEnabled: z.boolean().optional(),
    eventAccess: featureAccess.optional(),
    discussionsEnabled: z.boolean().optional(),
    discussionAccess: featureAccess.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'No fields to update' });
export class UpdateCommunityDto extends createZodDto(updateCommunitySchema) {}

export const guidelinesSchema = z.object({
  guidelines: z.array(guidelineText).max(10),
});
export class GuidelinesDto extends createZodDto(guidelinesSchema) {}

export const tagsSchema = z.object({
  tags: z.array(tagField).max(10),
});
export class TagsDto extends createZodDto(tagsSchema) {}

export const listMembersSchema = z.object({
  role: assignableRole.optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export class ListMembersDto extends createZodDto(listMembersSchema) {}

export const cursorQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export class CursorQueryDto extends createZodDto(cursorQuerySchema) {}

export type CreateCommunityInput = z.infer<typeof createCommunitySchema>;
export type UpdateCommunityInput = z.infer<typeof updateCommunitySchema>;
