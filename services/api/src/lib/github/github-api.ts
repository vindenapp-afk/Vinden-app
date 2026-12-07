/**
 * Minimal GitHub client for the GitHub App user authorization flow and the
 * repository picker. Plain fetch, no SDK. Tokens are only ever sent in the
 * Authorization header or a POST body, never in a URL, and never appear in
 * thrown errors.
 */
const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
const PAGE = 100;
/** Upper bound on repositories listed per user (all installations together). */
export const MAX_REPOS = 300;
const MAX_PAGES = Math.ceil(MAX_REPOS / PAGE);

/** GitHub rejected the user's tokens (revoked, app uninstalled, refresh token dead). */
export class GithubAuthError extends Error {
  constructor(public readonly detail: string) {
    super(`github auth rejected: ${detail}`);
    this.name = 'GithubAuthError';
  }
}
/** The authorization code is wrong, expired or already used. */
export class GithubCodeError extends Error {
  constructor(public readonly detail: string) {
    super(`github code rejected: ${detail}`);
    this.name = 'GithubCodeError';
  }
}
/** The repository or branch is not visible to this user through the app. */
export class GithubNotFoundError extends Error {
  constructor(public readonly detail: string) {
    super(`github not found: ${detail}`);
    this.name = 'GithubNotFoundError';
  }
}
/** GitHub is unreachable, slow, rate limited, or rejected our app credentials. */
export class GithubUnavailableError extends Error {
  constructor(public readonly detail: string) {
    super(`github unavailable: ${detail}`);
    this.name = 'GithubUnavailableError';
  }
}

export interface GithubTokens {
  accessToken: string;
  accessTokenExpiresAt: Date | null;
  refreshToken: string | null;
  refreshTokenExpiresAt: Date | null;
}

export interface GithubRepo {
  id: string;
  fullName: string;
  ownerLogin: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
  pushedAt: string | null;
}

interface RawRepo {
  id?: unknown;
  full_name?: unknown;
  owner?: { login?: unknown };
  private?: unknown;
  default_branch?: unknown;
  html_url?: unknown;
  pushed_at?: unknown;
}

function toRepo(r: RawRepo): GithubRepo | null {
  if (typeof r.id !== 'number' || typeof r.full_name !== 'string') return null;
  const fullName = r.full_name;
  return {
    id: String(r.id),
    fullName,
    ownerLogin: String(r.owner?.login ?? fullName.split('/')[0]),
    private: r.private === true,
    defaultBranch: typeof r.default_branch === 'string' ? r.default_branch : 'main',
    htmlUrl: typeof r.html_url === 'string' ? r.html_url : `https://github.com/${fullName}`,
    pushedAt: typeof r.pushed_at === 'string' ? r.pushed_at : null,
  };
}

export interface GithubApiOptions {
  clientId: string;
  clientSecret: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export class GithubApi {
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly opts: GithubApiOptions) {
    this.fetcher = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string }): string {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.opts.clientId,
      redirect_uri: params.redirectUri,
      state: params.state,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
      allow_signup: 'true',
    }).toString();
    return url.href;
  }

  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<GithubTokens> {
    return this.tokenRequest(
      { code, code_verifier: codeVerifier, redirect_uri: redirectUri },
      'code',
    );
  }

  refresh(refreshToken: string): Promise<GithubTokens> {
    return this.tokenRequest(
      { grant_type: 'refresh_token', refresh_token: refreshToken },
      'refresh',
    );
  }

  async getUser(token: string): Promise<{ id: string; login: string }> {
    const body = (await this.api(token, '/user')) as { id?: unknown; login?: unknown };
    if (
      (typeof body.id !== 'number' && typeof body.id !== 'string') ||
      typeof body.login !== 'string' ||
      !body.login
    ) {
      throw new GithubUnavailableError('unexpected /user response');
    }
    return { id: String(body.id), login: body.login.slice(0, 100) };
  }

  /** Repositories the user can reach through this app's installations. */
  async listRepos(token: string): Promise<GithubRepo[]> {
    const installs = (await this.api(token, `/user/installations?per_page=${PAGE}`)) as {
      installations?: { id: number }[];
    };
    const seen = new Map<string, GithubRepo>();
    for (const inst of installs.installations ?? []) {
      // Bounded pages: a misbehaving API that repeats a page cannot loop forever.
      for (let page = 1; page <= MAX_PAGES && seen.size < MAX_REPOS; page++) {
        const res = (await this.api(
          token,
          `/user/installations/${Number(inst.id)}/repositories?per_page=${PAGE}&page=${page}`,
        )) as { repositories?: RawRepo[] };
        const repos = res.repositories ?? [];
        for (const r of repos) {
          if (seen.size >= MAX_REPOS) break;
          const repo = toRepo(r);
          if (repo) seen.set(repo.id, repo);
        }
        if (repos.length < PAGE) break;
      }
    }
    return [...seen.values()].sort((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''));
  }

  /** A repository the user granted to the app, by its numeric id; null if not reachable. */
  async getRepo(token: string, repoId: string): Promise<GithubRepo | null> {
    if (!/^\d{1,20}$/.test(repoId)) return null;
    let body: RawRepo;
    try {
      body = (await this.api(token, `/repositories/${repoId}`)) as RawRepo;
    } catch (e) {
      if (e instanceof GithubNotFoundError) return null;
      throw e;
    }
    return toRepo(body);
  }

  /** The commit SHA at the head of `branch`; null if the branch does not exist or is empty. */
  async getBranchHeadSha(token: string, fullName: string, branch: string): Promise<string | null> {
    const [owner, repo] = fullName.split('/');
    let body: { commit?: { sha?: unknown } };
    try {
      body = (await this.api(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches/${encodeURIComponent(branch)}`,
      )) as { commit?: { sha?: unknown } };
    } catch (e) {
      if (e instanceof GithubNotFoundError) return null;
      throw e;
    }
    const sha = body.commit?.sha;
    return typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  }

  /**
   * Revoke the user's authorization of this app (all of its tokens). True when
   * GitHub confirms or the grant is already gone; false when it could not be
   * confirmed (the caller still forgets the tokens locally).
   */
  async revokeGrant(accessToken: string): Promise<boolean> {
    try {
      const basic = Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString(
        'base64',
      );
      const res = await this.fetcher(
        `${API}/applications/${encodeURIComponent(this.opts.clientId)}/grant`,
        {
          method: 'DELETE',
          headers: {
            ...this.headers(),
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ access_token: accessToken }),
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      return res.status === 204 || res.status === 404 || res.status === 422;
    } catch {
      return false;
    }
  }

  private headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Vinden',
    };
  }

  private async tokenRequest(
    fields: Record<string, string>,
    kind: 'code' | 'refresh',
  ): Promise<GithubTokens> {
    let res: Response;
    try {
      res = await this.fetcher(TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'Vinden',
        },
        body: new URLSearchParams({
          client_id: this.opts.clientId,
          client_secret: this.opts.clientSecret,
          ...fields,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new GithubUnavailableError(e instanceof Error ? e.name : 'network');
    }
    if (res.status >= 500 || res.status === 429)
      throw new GithubUnavailableError(`token http ${res.status}`);
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const error = typeof body.error === 'string' ? body.error : null;
    if (
      error === 'bad_verification_code' ||
      error === 'redirect_uri_mismatch' ||
      error === 'bad_code_verifier'
    ) {
      throw new GithubCodeError(error);
    }
    if (error === 'bad_refresh_token') throw new GithubAuthError(error);
    if (error || !res.ok || typeof body.access_token !== 'string' || !body.access_token) {
      // incorrect_client_credentials and friends: our configuration, not the user.
      throw new GithubUnavailableError(error ?? `token http ${res.status}`);
    }
    if (kind === 'refresh' && typeof body.refresh_token !== 'string') {
      throw new GithubUnavailableError('refresh without a new refresh token');
    }
    const at = (seconds: unknown) =>
      typeof seconds === 'number' && seconds > 0 ? new Date(this.now() + seconds * 1000) : null;
    return {
      accessToken: body.access_token,
      accessTokenExpiresAt: at(body.expires_in),
      refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
      refreshTokenExpiresAt: at(body.refresh_token_expires_in),
    };
  }

  private async api(token: string, path: string): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetcher(`${API}${path}`, {
        headers: { ...this.headers(), Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new GithubUnavailableError(e instanceof Error ? e.name : 'network');
    }
    if (res.status === 401) throw new GithubAuthError(`http 401 ${path.split('?')[0]}`);
    if (res.status === 404) throw new GithubNotFoundError(`http 404 ${path.split('?')[0]}`);
    if (!res.ok) throw new GithubUnavailableError(`http ${res.status} ${path.split('?')[0]}`);
    return res.json();
  }
}
