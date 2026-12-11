/**
 * Evidence package a candidate shares when applying (frozen at apply time).
 * Recruiters get it inside `GET /applications/:id` (`evidence`); candidates
 * read their own copy at `GET /jobs/applied/:applicationId/evidence`.
 */
import type { ApiClient } from './client'

export const getSharedEvidence = (client: ApiClient, applicationId: string) =>
  client.get(`/jobs/applied/${applicationId}/evidence`)
/** What applying now would share (dry run): the same package plus `hasResume`. */
export const getApplyPreview = (client: ApiClient) => client.get('/jobs/apply-preview')

export type EvidenceWorkVM = {
  postId: string
  title: string
  summary: string | null
  skills: string[]
  repo: string | null
  shortSha: string | null
  commitUrl: string | null
  confidence: number | null
  workScore: number | null
  strong: string[]
  weak: string[]
  /** Red flags the verifier raised (e.g. fork, archived repo, bursty history). */
  concerns: string[]
  /** When the verification finished (ISO), or null. */
  verifiedAt: string | null
  /** Full (company) assessment report frozen with the package, or null. */
  assessment: any | null
}

const messages = (list: unknown) =>
  Array.isArray(list) ? list.map((s: any) => (typeof s === 'string' ? s : s?.message)).filter(Boolean) : []

/** API evidence → view model; null when the application has no snapshot. */
export function mapEvidence(e: any): { sharedAt: string | null; sha256: string | null; works: EvidenceWorkVM[] } | null {
  if (!e) return null
  return {
    sharedAt: e.sharedAt ?? e.capturedAt ?? null,
    sha256: e.sha256 ?? null,
    works: (e.works ?? []).map((w: any) => ({
      postId: w.postId,
      title: w.title,
      summary: w.summary ?? null,
      skills: w.skills ?? [],
      repo: w.submission?.repo ?? null,
      shortSha: w.submission?.commitSha ? String(w.submission.commitSha).slice(0, 7) : null,
      commitUrl: w.submission ? `${w.submission.repoUrl}/tree/${w.submission.commitSha}` : null,
      confidence: w.verification?.confidence ?? null,
      workScore: w.verification?.workScore ?? null,
      strong: messages(w.verification?.strongSignals),
      weak: messages(w.verification?.weakSignals),
      concerns: messages(w.verification?.concerns),
      verifiedAt: w.verification?.completedAt ?? null,
      assessment: w.assessment ?? null,
    })),
  }
}

/**
 * Verification signals are written to the candidate ("matches your Hatch
 * account email", "You authored ..."). A company reads them about someone
 * else, so show them in the third person. Display only: the frozen snapshot
 * is not changed.
 */
export function toCompanyWording(text: string): string {
  return text
    .replace(/\bYour\b/g, "The candidate's")
    .replace(/\byour\b/g, "the candidate's")
    .replace(/\bYou\b/g, 'The candidate')
    .replace(/\byou\b/g, 'the candidate')
}
