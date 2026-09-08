import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const getNotificationsQuerySchema = z.object({
  category: z.enum(['activities', 'connections', 'events', 'mentions']).optional(),
  datePreset: z.enum(['today', 'last_7_days', 'last_30_days', 'all']).default('all'),
  cursor: z.string().optional(),
});

export class GetNotificationsQueryDto extends createZodDto(getNotificationsQuerySchema) {}

export const markReadBodySchema = z.object({
  notificationIds: z.array(z.string().uuid()),
});

export class MarkReadBodyDto extends createZodDto(markReadBodySchema) {}
