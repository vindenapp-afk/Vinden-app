import { z } from 'zod';

/**
 * Vinden V1 — response schemas (no request bodies: POST takes only the path
 * param). The public/owner split (§0-11/§0-16) is enforced service-side; these
 * schemas document the wire shapes.
 */

export const signalSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const scoreComponentsSchema = z.object({
  source: z.number(),
  ownership: z.number(),
  activity: z.number(),
  complexity: z.number(),
  completeness: z.number(),
  category: z.string(),
  complexityLevel: z.string(),
});

/** POST /works/:postId/verification — the freshly-upserted processing row. */
export const verificationRequestedResponseSchema = z.object({
  postId: z.string().uuid(),
  status: z.enum(['processing', 'completed', 'failed', 'unverifiable']),
  sourceType: z.enum(['github', 'pdf', 'pptx', 'gdoc', 'gslides']).nullable(),
  sourceRef: z.string().nullable(),
  requestedAt: z.string(),
});

/**
 * GET /works/:postId/verification. Everyone (who can see the work) gets the
 * base; score fields appear publicly ONLY when verified=true (§0-16); the
 * owner additionally gets weakSignals/concerns/failureReason/stepOutputs/
 * improvementSuggestions/suggestedSkills.
 */
export const verificationReportResponseSchema = z.object({
  postId: z.string().uuid(),
  status: z.enum(['processing', 'completed', 'failed', 'unverifiable']),
  verified: z.boolean(),
  generatedAt: z.string().nullable(),
  stale: z.boolean(),
  reportVersion: z.string(),
  confidence: z.number().nullable().optional(),
  workScore: z.number().nullable().optional(),
  scoreComponents: scoreComponentsSchema.nullable().optional(),
  strongSignals: z.array(signalSchema).optional(),
  skills: z
    .array(
      z.object({
        skill: z.string(),
        evidenceBacked: z.boolean(),
        // 0..100 per-skill evidence score; null for tags added after the verify run.
        score: z.number().nullable(),
      }),
    )
    .optional(),
  // Owner-only ↓
  weakSignals: z.array(signalSchema).optional(),
  concerns: z.array(signalSchema).optional(),
  failureReason: z.string().nullable().optional(),
  stepOutputs: z.unknown().optional(),
  improvementSuggestions: z.array(z.string()).optional(),
  suggestedSkills: z.array(z.string()).optional(),
});

export type VerificationReportResponse = z.infer<typeof verificationReportResponseSchema>;
export type VerificationRequestedResponse = z.infer<typeof verificationRequestedResponseSchema>;
