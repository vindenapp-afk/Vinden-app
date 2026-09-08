import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Create-conversation is a discriminated union on `type`:
 *  - direct: { type:'direct', targetUserId }
 *  - group:  { type:'group', title, memberIds[], avatarMediaId? }
 * (community conversations are resolved lazily via GET /communities/:id/conversation,
 *  never created through this endpoint.)
 */
export const createConversationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('direct'),
    targetUserId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('group'),
    title: z.string().trim().min(1).max(120),
    memberIds: z.array(z.string().uuid()).min(1).max(99), // + creator ⇒ ≤100
    avatarMediaId: z.string().uuid().optional(),
  }),
]);
// Discriminated unions can't back a createZodDto class (a union isn't a valid
// base class), so this one is validated via a per-param ZodValidationPipe in
// the controller; the inferred types below type the handler param.
export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type CreateGroupInput = Extract<CreateConversationInput, { type: 'group' }>;

export const listConversationsSchema = z.object({
  cursor: z.string().optional(), // opaque: "{isPinned}:{lastMessageAt}:{conversationId}" or conversationId
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export class ListConversationsDto extends createZodDto(listConversationsSchema) {}

/** Admin-only conversation patch (rename/icon/permissions). */
export const patchConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    avatarMediaId: z.string().uuid().nullable().optional(),
    sendPermission: z.enum(['everyone', 'admins']).optional(),
    addPermission: z.enum(['everyone', 'admins']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export class PatchConversationDto extends createZodDto(patchConversationSchema) {}

/** Per-user prefs on a conversation (any participant). */
export const patchMyParticipantSchema = z
  .object({
    isMuted: z.boolean().optional(),
    isPinned: z.boolean().optional(),
    notifLevel: z.enum(['all', 'mentions']).optional(),
    showReadReceipts: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export class PatchMyParticipantDto extends createZodDto(patchMyParticipantSchema) {}

export const addParticipantsSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(99),
});
export class AddParticipantsDto extends createZodDto(addParticipantsSchema) {}

export const patchParticipantRoleSchema = z.object({
  role: z.enum(['member', 'admin']),
});
export class PatchParticipantRoleDto extends createZodDto(patchParticipantRoleSchema) {}
