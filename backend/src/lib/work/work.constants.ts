/**
 * Stage 9 — shared Work-Section constants. Kept in `lib/` so both the content
 * module (which owns the authored skills/intents on create/update) and the works
 * module (which owns the post-window PUT/PATCH endpoints) build their Zod schemas
 * from one source of truth without a cross-module import (ESLint boundary rule).
 */

export const WORK_INTENT_TYPES = [
  'showcasing',
  'collaborators',
  'opportunities',
  'feedback',
  'beta_testers',
  'investors',
  'hiring',
] as const;
export type WorkIntentTypeValue = (typeof WORK_INTENT_TYPES)[number];

export const WORK_INTENT_STATUSES = ['open', 'filled'] as const;

export const WORK_VIEW_SOURCES = ['feed', 'profile', 'community', 'search', 'direct'] as const;

export const WORK_LINK_TYPES = ['github', 'figma', 'youtube'] as const;

/** ≤10 skills per work (app-enforced, the post_tags precedent). */
export const MAX_WORK_SKILLS = 10;
/** ≤7 intents per work (one per type). */
export const MAX_WORK_INTENTS = 7;
/** Free-text skill: lowercased, ≤60 chars (matches user_skills / job_skills_required). */
export const WORK_SKILL_MAX_LEN = 60;

/** Redis dedupe window for a counted view: one per (viewer, work) per 6h (§0). */
export const WORK_VIEW_DEDUPE_SECONDS = 21_600;
