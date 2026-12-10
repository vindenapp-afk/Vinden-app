/**
 * AI interview on a submitted, verified work (candidate only).
 *   POST /works/:postId/interview                     { roleFamily, consentPolicyVersion } start or resume
 *   GET  /works/:postId/interview                     session view
 *   POST /works/:postId/interview/turns/:idx/answer   { answer }  (idempotent)
 */
import type { ApiClient } from './client'

export const ROLE_FAMILIES = [
  { key: 'backend', label: 'Backend' },
  { key: 'frontend', label: 'Frontend' },
  { key: 'fullstack', label: 'Full stack' },
  { key: 'data_ml', label: 'Data / ML' },
  { key: 'mobile', label: 'Mobile' },
  { key: 'devops', label: 'DevOps' },
]

/** Version of the interview disclosure shown before starting. */
export const INTERVIEW_CONSENT_VERSION = 'interview-2026-12-09'

/** One sentence the consent checkbox confirms. */
export const INTERVIEW_DISCLOSURE =
  'I understand how my answers are used, shared and kept, as described above.'

/**
 * What the candidate agrees to (version INTERVIEW_CONSENT_VERSION). Changing
 * this text needs a new version here and in the API.
 */
export const INTERVIEW_DISCLOSURE_POINTS = [
  'Your answers are sent to AI providers, which score how well you understand this project: design, trade-offs, debugging and ownership.',
  'The interview has a fixed number of questions and a time limit. If time or the budget runs out, it ends early and the report says so.',
  'The report (scores, strengths, areas to improve) is stored with your work. When you apply to a job, the company gets the full report, including short excerpts of your answers.',
  'Answer text is cleared after 180 days; reports are deleted after 2 years. Copies a company received when you applied stay with that application until you delete your account.',
  'Each project gets one interview. Deleting your account deletes your answers and reports.',
]

export const startInterview = (client: ApiClient, postId: string, roleFamily: string) =>
  client.post(`/works/${postId}/interview`, { roleFamily, consentPolicyVersion: INTERVIEW_CONSENT_VERSION })
export const getInterview = (client: ApiClient, postId: string) => client.get(`/works/${postId}/interview`)
export const answerInterview = (client: ApiClient, postId: string, idx: number, answer: string) =>
  client.post(`/works/${postId}/interview/turns/${idx}/answer`, { answer })

export function interviewStatusLabel(status: string | null | undefined) {
  switch (status) {
    case 'in_progress':
      return 'In progress'
    case 'completed':
      return 'Completed'
    case 'budget_exhausted':
      return 'Ended early'
    case 'abandoned':
      return 'Abandoned'
    default:
      return 'Not started'
  }
}
