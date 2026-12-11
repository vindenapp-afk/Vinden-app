/**
 * Assessment report (blueprint 5).
 *   GET /works/:postId/assessment  candidate's own limited view
 * Companies receive the full report inside the evidence package (evidence.ts).
 */
import type { ApiClient } from './client'

export const getAssessment = (client: ApiClient, postId: string) => client.get(`/works/${postId}/assessment`)

export const ROLE_FAMILY_LABELS: Record<string, string> = {
  backend: 'Backend',
  frontend: 'Frontend',
  fullstack: 'Full stack',
  data_ml: 'Data / ML',
  mobile: 'Mobile',
  devops: 'DevOps',
}

/** Repository proof of authorship on the ownership dimension (report v2). */
export const OWNERSHIP_BAND_LABELS: Record<string, string> = {
  strong: 'Strong',
  moderate: 'Moderate',
  weak: 'Weak',
}

/** "Repository proof: Strong", or null when the dimension has no band. */
export function ownershipBandLabel(d: { band?: string | null }) {
  return d.band ? `Repository proof: ${OWNERSHIP_BAND_LABELS[d.band] ?? d.band}` : null
}

/** Display text for a dimension score (null = not assessed, never zero). */
export function dimensionScoreLabel(d: { assessed?: boolean; score?: number | null; band?: string | null }) {
  if (d.assessed && d.score != null) return String(d.score)
  // Ownership with repository proof but no interview score shows the band.
  if (d.assessed && d.band) return OWNERSHIP_BAND_LABELS[d.band] ?? d.band
  return 'Not assessed'
}
