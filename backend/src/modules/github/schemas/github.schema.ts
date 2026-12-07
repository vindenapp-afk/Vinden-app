import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const completeGithubSchema = z.object({
  state: z.string().min(16).max(200),
  code: z.string().min(1).max(200),
});
export class CompleteGithubDto extends createZodDto(completeGithubSchema) {}
