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
export const INTERVIEW_CONSENT_VERSION = 'interview-2026-12'

export const INTERVIEW_DISCLOSURE =
  'Your answers are processed by AI providers to evaluate your understanding of this project. ' +
  'Transcripts and the resulting report are stored with your work and shared with companies you apply to. ' +
  'You can delete them by deleting your account.'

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
