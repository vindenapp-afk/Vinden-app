/**
 * GitHub connection (GitHub App user authorization). `client` is the object
 * from `useApi()`. The browser leaves for GitHub with the URL from
 * startGithubConnect and returns to /settings/github, where
 * parseGithubCallback decides what to do with the query string.
 */
import type { ApiClient } from './client'

export type GithubStatus = {
  configured: boolean
  connected: boolean
  status: 'active' | 'revoked' | null
  login: string | null
  connectedAt: string | null
  installUrl: string | null
  /** One-time project submissions used / allowed. */
  projects: { used: number; limit: number }
}

export type GithubRepo = {
  id: string
  fullName: string
  ownerLogin: string
  private: boolean
  defaultBranch: string
  htmlUrl: string
  pushedAt: string | null
}

/** sessionStorage key holding the state of the connect attempt in flight. */
export const GITHUB_STATE_KEY = 'vinden.github-state'

export const getGithubStatus = (client: ApiClient): Promise<GithubStatus> => client.get('/integrations/github')
export const startGithubConnect = (client: ApiClient): Promise<{ url: string; state: string }> =>
  client.post('/integrations/github/connect')
export const completeGithubConnect = (client: ApiClient, state: string, code: string): Promise<GithubStatus> =>
  client.post('/integrations/github/complete', { state, code })
export const disconnectGithub = (client: ApiClient): Promise<{ disconnected: boolean; revokedAtGithub: boolean }> =>
  client.del('/integrations/github')
export const listGithubRepos = (client: ApiClient): Promise<{ items: GithubRepo[]; installUrl: string }> =>
  client.get('/integrations/github/repos')

/** Only ever send the browser to GitHub itself. */
export function isGithubUrl(href: string): boolean {
  try {
    const url = new URL(href)
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password
  } catch {
    return false
  }
}

/** Typed backend error code (problem-details `type` suffix), e.g. github_reconnect_required. */
export function githubErrorCode(error: unknown): string | null {
  const type = (error as { body?: { type?: unknown } } | null)?.body?.type
  if (typeof type !== 'string') return null
  const code = type.split('/').pop() ?? ''
  return code.startsWith('github_') ? code : null
}

export type GithubCallback =
  | { kind: 'none' }
  | { kind: 'complete'; state: string; code: string }
  | { kind: 'installed' }
  | { kind: 'error'; message: string }

/**
 * Classify the query string GitHub sent back. `expectedState` is the state
 * saved before leaving; a missing or different state is never completed.
 */
export function parseGithubCallback(search: string, expectedState: string | null): GithubCallback {
  const params = new URLSearchParams(search)
  if (params.has('error')) {
    return {
      kind: 'error',
      message:
        params.get('error') === 'access_denied'
          ? 'GitHub connection was cancelled.'
          : 'GitHub could not complete the connection. Please try again.',
    }
  }
  if (params.has('code') || params.has('state')) {
    const state = params.get('state')
    const code = params.get('code')
    if (!state || !code || !expectedState || state !== expectedState) {
      return { kind: 'error', message: 'This GitHub connection request expired. Please connect again.' }
    }
    return { kind: 'complete', state, code }
  }
  // Back from installing or changing the app's repository access on GitHub.
  if (params.has('installation_id') || params.has('setup_action')) return { kind: 'installed' }
  return { kind: 'none' }
}

/** Human copy for a GitHub error shown on web and mobile. */
export function githubErrorMessage(error: unknown): string {
  switch (githubErrorCode(error)) {
    case 'github_not_configured':
      return 'GitHub connection is not available yet.'
    case 'github_reconnect_required':
      return 'Your GitHub connection expired or was revoked. Connect GitHub again.'
    case 'github_account_in_use':
      return 'This GitHub account is already connected to another Vinden account.'
    case 'github_unavailable':
      return 'GitHub is not responding right now. Try again in a few minutes.'
    case 'github_state_invalid':
    case 'github_code_invalid':
      return 'This GitHub connection request expired. Please connect again.'
    case 'github_not_connected':
      return 'Connect your GitHub account first.'
    default:
      return (error as Error | null)?.message || 'Something went wrong with GitHub. Please try again.'
  }
}
