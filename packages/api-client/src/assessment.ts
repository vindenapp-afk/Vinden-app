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

/** Display text for a dimension score (null = not assessed, never zero). */
export function dimensionScoreLabel(d: { assessed?: boolean; score?: number | null }) {
  return d.assessed && d.score != null ? `${d.score}/100` : 'Not assessed'
}
