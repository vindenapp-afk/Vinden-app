import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const createConnectionSchema = z.object({
  targetUserId: z.string().uuid(),
});
export class CreateConnectionDto extends createZodDto(createConnectionSchema) {}

export const updateConnectionSchema = z.object({
  action: z.enum(['accept', 'decline', 'withdraw']),
});
export class UpdateConnectionDto extends createZodDto(updateConnectionSchema) {}

export const listConnectionsSchema = z.object({
  state: z.enum(['pending', 'accepted', 'blocked']).optional(),
  cursor: z.string().uuid().optional(),
});
export class ListConnectionsDto extends createZodDto(listConnectionsSchema) {}
