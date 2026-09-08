import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ---- Auth Response Schemas ----

export const routingDecisionSchema = z.object({
  route: z.enum(['onboarding', 'home']),
  user: z.object({
    id: z.string().uuid(),
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    avatarUrl: z.string(),
  }),
  onboardingStep: z.number().optional(),
});

export class RoutingDecisionDto extends createZodDto(routingDecisionSchema) {}

export const sessionListItemSchema = z.object({
  id: z.string(),
  status: z.string(),
  lastActiveAt: z.number().nullable(),
  expireAt: z.number().nullable(),
});

export const sessionListResponseSchema = z.object({
  sessions: z.array(sessionListItemSchema),
});

export class SessionListResponseDto extends createZodDto(sessionListResponseSchema) {}

// ---- Local auth (email/password) ----

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export class LoginDto extends createZodDto(loginSchema) {}

// ---- Google sign-in ----

export const googleLoginSchema = z.object({
  idToken: z.string().min(1),
});

export class GoogleLoginDto extends createZodDto(googleLoginSchema) {}
