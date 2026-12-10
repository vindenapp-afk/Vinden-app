import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ROLE_FAMILIES } from '../interview.service';

export const startInterviewSchema = z.object({
  roleFamily: z.enum(ROLE_FAMILIES),
  // Version of the interview disclosure the candidate accepted (M6 enforces it).
  consentPolicyVersion: z.string().min(1).max(40).optional(),
});
export class StartInterviewDto extends createZodDto(startInterviewSchema) {}

export const answerSchema = z.object({
  answer: z.string().min(1).max(4000),
});
export class AnswerDto extends createZodDto(answerSchema) {}
