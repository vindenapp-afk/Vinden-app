import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ---- Webhook Event Schemas ----

export const clerkWebhookUserDataSchema = z.object({
  id: z.string(),
  first_name: z.string().nullable().optional(),
  last_name: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  email_addresses: z
    .array(
      z.object({
        email_address: z.string().email(),
        id: z.string(),
      }),
    )
    .optional()
    .default([]),
  external_accounts: z
    .array(
      z.object({
        provider: z.string(),
        provider_user_id: z.string(),
        email_address: z.string().email().optional(),
      }),
    )
    .optional()
    .default([]),
});

export type ClerkWebhookUserData = z.infer<typeof clerkWebhookUserDataSchema>;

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
