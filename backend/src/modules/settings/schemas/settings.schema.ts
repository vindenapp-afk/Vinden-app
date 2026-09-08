import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const updateNotificationSettingsSchema = z.object({
  allEnabled: z.boolean().optional(),
  newFollowers: z.boolean().optional(),
  newConnections: z.boolean().optional(),
  mentions: z.boolean().optional(),
  messages: z.boolean().optional(),
  events: z.boolean().optional(),
});
export class UpdateNotificationSettingsDto extends createZodDto(updateNotificationSettingsSchema) {}

// Replace semantics (see SettingsService.updateInterests), so an empty array is
// the legitimate "clear all my interests" — not a validation error.
export const updateInterestsSchema = z.object({
  topics: z.array(z.string()).max(50),
});
export class UpdateInterestsDto extends createZodDto(updateInterestsSchema) {}

// ---- Account ----
// Email is Clerk-managed and read-only here; the client renders it from Clerk
// and we echo the stored primaryEmail so the screen has a fallback.
export const updateAccountSchema = z
  .object({
    mobile: z.string().trim().max(20).nullable().optional(),
    countryCode: z.string().trim().max(8).nullable().optional(),
    displayLanguage: z.string().trim().max(40).nullable().optional(),
    location: z.string().trim().max(255).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'empty_update' });
export class UpdateAccountDto extends createZodDto(updateAccountSchema) {}

// ---- Privacy & Visibility ----
export const POSTS_VISIBILITY = ['everyone', 'communities', 'connections'] as const;
export const COMMUNITY_VISIBILITY = ['everyone', 'communities', 'connections', 'no_one'] as const;
export const CONTACT_VISIBILITY = ['public', 'connections', 'no_one'] as const;

/** Mirrors DEFAULT_PRIVACY in frontend/lib/settings.ts — a user with no row. */
export const DEFAULT_PRIVACY = {
  showOnProfile: { email: false, phone: false, location: true, school: true, companies: true },
  postsVisibility: 'everyone',
  communityVisibility: 'everyone',
  contactVisibility: 'connections',
} as const;

export const updatePrivacySchema = z
  .object({
    showOnProfile: z
      .object({
        email: z.boolean(),
        phone: z.boolean(),
        location: z.boolean(),
        school: z.boolean(),
        companies: z.boolean(),
      })
      .partial()
      .optional(),
    postsVisibility: z.enum(POSTS_VISIBILITY).optional(),
    communityVisibility: z.enum(COMMUNITY_VISIBILITY).optional(),
    contactVisibility: z.enum(CONTACT_VISIBILITY).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'empty_update' });
export class UpdatePrivacyDto extends createZodDto(updatePrivacySchema) {}

// ---- Communities & Feed ----
export const updateJourneySchema = z.object({
  journeyPoint: z.string().trim().min(1).max(40),
});
export class UpdateJourneyDto extends createZodDto(updateJourneySchema) {}
