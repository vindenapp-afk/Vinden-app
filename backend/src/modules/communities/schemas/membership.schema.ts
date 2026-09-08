import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const assignableRole = z.enum(['admin', 'moderator', 'analyst', 'member']);

export const setRolesSchema = z.object({
  assignments: z.array(z.object({ userId: z.string().uuid(), role: assignableRole })).max(45),
});
export class SetRolesDto extends createZodDto(setRolesSchema) {}

export const setMemberRoleSchema = z.object({
  role: assignableRole,
});
export class SetMemberRoleDto extends createZodDto(setMemberRoleSchema) {}

export const patchMemberSchema = z.object({
  isApprovedPoster: z.boolean(),
});
export class PatchMemberDto extends createZodDto(patchMemberSchema) {}

export const leaveSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
export class LeaveDto extends createZodDto(leaveSchema) {}

export const inviteSchema = z.object({
  inviteeIds: z.array(z.string().uuid()).min(1).max(20),
});
export class InviteDto extends createZodDto(inviteSchema) {}

export type SetRolesInput = z.infer<typeof setRolesSchema>;
