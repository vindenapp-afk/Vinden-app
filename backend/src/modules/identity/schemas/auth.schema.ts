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
  createdAt: z.number(),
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

// ---- Email/password signup + OTP verification ----

// Mirrors the checklist mobile/web show live while typing (Figma's Create
// Password screen): 8+ chars, a number, a symbol, an uppercase letter.
export const passwordStrengthSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[0-9]/, 'Password must include a number')
  .regex(/[^A-Za-z0-9]/, 'Password must include a symbol')
  .regex(/[A-Z]/, 'Password must include an uppercase letter');

export const registerSchema = z.object({
  email: z.string().email(),
  password: passwordStrengthSchema,
});

export class RegisterDto extends createZodDto(registerSchema) {}

export const verifyOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
});

export class VerifyOtpDto extends createZodDto(verifyOtpSchema) {}

export const resendOtpSchema = z.object({
  email: z.string().email(),
});

export class ResendOtpDto extends createZodDto(resendOtpSchema) {}

// ---- Password reset (existing accounts) ----

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export class ForgotPasswordDto extends createZodDto(forgotPasswordSchema) {}

export const resetPasswordSchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  newPassword: passwordStrengthSchema,
});

export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}
