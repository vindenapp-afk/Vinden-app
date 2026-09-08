import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const reportMemberSchema = z.object({
  reason: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(1000).optional(),
});
export class ReportMemberDto extends createZodDto(reportMemberSchema) {}

export const listReportsSchema = z.object({
  entityType: z.enum(['post', 'comment', 'profile', 'event']).optional(),
  status: z.enum(['pending', 'reviewed', 'actioned', 'dismissed']).default('pending'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export class ListReportsDto extends createZodDto(listReportsSchema) {}

export const reportActionSchema = z.object({
  action: z.enum(['remove', 'dismiss']),
});
export class ReportActionDto extends createZodDto(reportActionSchema) {}

export const analyticsQuerySchema = z.object({
  range: z.enum(['7', '30', '90', 'all']).default('30'),
});
export class AnalyticsQueryDto extends createZodDto(analyticsQuerySchema) {}
