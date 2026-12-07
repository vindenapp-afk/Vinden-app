/**
 * GitHub connect (slice 1): token encryption, the GitHub client (stubbed
 * fetch), the service (in-memory database and Redis fakes) and the config
 * rules. No network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { DomainException } from '../src/common/exceptions/domain.exception';
import { configSchema } from '../src/lib/config/config.schema';
import {
  decryptToken,
  encryptToken,
  GithubApi,
  GithubAuthError,
  GithubCodeError,
  GithubTokens,
  GithubUnavailableError,
  MAX_REPOS,
  TokenDecryptError,
} from '../src/lib/github';
import { GithubService } from '../src/modules/github/github.service';

const KEY_B64 = randomBytes(32).toString('base64');
const KEY = Buffer.from(KEY_B64, 'base64');
const ACCESS = 'ghu_ACCESS_TOKEN_secret_value_1';
const REFRESH = 'ghr_REFRESH_TOKEN_secret_value_1';

// ---------------------------------------------------------------- crypto
test('token encryption round-trips and hides the token', () => {
  const blob = encryptToken(KEY, 'user-1', ACCESS);
  assert.ok(blob.startsWith('v1.'));
  assert.ok(!blob.includes(ACCESS));
  assert.equal(decryptToken(KEY, 'user-1', blob), ACCESS);
  assert.notEqual(encryptToken(KEY, 'user-1', ACCESS), blob, 'random IV per encryption');
});

test('a token copied to another user, tampered with, or read with another key fails', () => {
  const blob = encryptToken(KEY, 'user-1', ACCESS);
  assert.throws(() => decryptToken(KEY, 'user-2', blob), TokenDecryptError);
  const parts = blob.split('.');
  parts[3] = Buffer.from(
    'x' + Buffer.from(parts[3], 'base64url').toString('latin1'),
    'latin1',
  ).toString('base64url');
  assert.throws(() => decryptToken(KEY, 'user-1', parts.join('.')), TokenDecryptError);
  assert.throws(() => decryptToken(randomBytes(32), 'user-1', blob), TokenDecryptError);
  assert.throws(() => decryptToken(KEY, 'user-1', 'garbage'), TokenDecryptError);
});

// ---------------------------------------------------------------- client
type Call = { url: string; init: RequestInit };
function stubFetch(
  handler: (url: string, init: RequestInit) => { status?: number; body?: unknown },
) {
  const calls: Call[] = [];
  const fn = (async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const { status = 200, body = {} } = handler(String(url), init);
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fn, calls };
}
const api = (fetchFn: typeof fetch) =>
  new GithubApi({
    clientId: 'Iv1.client',
    clientSecret: 'app-secret',
    fetch: fetchFn,
    now: () => 1_000_000,
  });

test('code exchange sends the verifier in the body and computes expiries', async () => {
  const { fn, calls } = stubFetch(() => ({
    body: {
      access_token: ACCESS,
      expires_in: 28800,
      refresh_token: REFRESH,
      refresh_token_expires_in: 15897600,
    },
  }));
  const t = await api(fn).exchangeCode(
    'the-code',
    'the-verifier',
    'http://localhost:8080/settings/github',
  );
  assert.equal(t.accessToken, ACCESS);
  assert.equal(t.accessTokenExpiresAt?.getTime(), 1_000_000 + 28_800_000);
  assert.equal(t.refreshToken, REFRESH);
  const body = String(calls[0].init.body);
  assert.match(body, /code_verifier=the-verifier/);
  assert.ok(!calls[0].url.includes('the-code') && !calls[0].url.includes('secret'));
});

test('token endpoint errors map to code / auth / unavailable', async () => {
  const run = (error: string) =>
    api(stubFetch(() => ({ body: { error } })).fn).exchangeCode('c', 'v', 'http://x');
  await assert.rejects(run('bad_verification_code'), GithubCodeError);
  await assert.rejects(run('incorrect_client_credentials'), GithubUnavailableError);
  await assert.rejects(
    api(stubFetch(() => ({ body: { error: 'bad_refresh_token' } })).fn).refresh(REFRESH),
    GithubAuthError,
  );
  await assert.rejects(
    api(stubFetch(() => ({ status: 502 })).fn).refresh(REFRESH),
    GithubUnavailableError,
  );
  const offline = (async () => {
    throw new TypeError('fetch failed');
  }) as unknown as typeof fetch;
  await assert.rejects(api(offline).getUser(ACCESS), GithubUnavailableError);
});

test('errors never carry the token', async () => {
  const { fn } = stubFetch(() => ({ status: 500 }));
  const err = await api(fn)
    .getUser(ACCESS)
    .catch((e: Error) => e);
  assert.ok(err instanceof GithubUnavailableError);
  assert.ok(!err.message.includes(ACCESS));
});

test('repo listing walks installations and pages, dedupes, caps and sorts', async () => {
  const repo = (id: number, pushed: string) => ({
    id,
    full_name: `o/r${id}`,
    owner: { login: 'o' },
    private: id % 2 === 0,
    default_branch: 'main',
    html_url: `https://github.com/o/r${id}`,
    pushed_at: pushed,
  });
  const { fn, calls } = stubFetch((url) => {
    if (url.includes('/user/installations?'))
      return { body: { installations: [{ id: 1 }, { id: 2 }] } };
    if (url.includes('/installations/1/') && url.endsWith('&page=1'))
      return {
        body: { repositories: Array.from({ length: 100 }, (_, i) => repo(i + 1, '2026-01-01')) },
      };
    if (url.includes('/installations/1/'))
      return { body: { repositories: [repo(101, '2026-06-01')] } };
    return { body: { repositories: [repo(5, '2026-01-01'), repo(500, '2026-03-01')] } };
  });
  const repos = await api(fn).listRepos(ACCESS);
  assert.equal(repos.length, 102); // 101 + one new (5 is a duplicate)
  assert.equal(repos[0].id, '101');
  assert.equal(repos[1].id, '500');
  assert.ok(
    calls.every(
      (c) => (c.init.headers as Record<string, string>).Authorization === `Bearer ${ACCESS}`,
    ),
  );
  assert.ok(calls.every((c) => !c.url.includes(ACCESS)));

  const many = stubFetch((url) =>
    url.includes('/user/installations?')
      ? { body: { installations: [{ id: 1 }] } }
      : {
          body: {
            repositories: Array.from({ length: 100 }, (_, i) =>
              repo(Number(new URL(url).searchParams.get('page')) * 1000 + i, '2026-01-01'),
            ),
          },
        },
  );
  assert.equal((await api(many.fn).listRepos(ACCESS)).length, MAX_REPOS);

  // The same full page forever (broken pagination) still terminates.
  const stuck = stubFetch((url) =>
    url.includes('/user/installations?')
      ? { body: { installations: [{ id: 1 }] } }
      : { body: { repositories: Array.from({ length: 100 }, (_, i) => repo(i, '2026-01-01')) } },
  );
  assert.equal((await api(stuck.fn).listRepos(ACCESS)).length, 100);
  assert.equal(stuck.calls.length, 1 + 3);
});

test('a 401 from the API is an auth error; revoke grant treats gone as done', async () => {
  await assert.rejects(
    api(stubFetch(() => ({ status: 401 })).fn).listRepos(ACCESS),
    GithubAuthError,
  );
  const ok = stubFetch(() => ({ status: 204 }));
  assert.equal(await api(ok.fn).revokeGrant(ACCESS), true);
  assert.equal(ok.calls[0].init.method, 'DELETE');
  assert.ok(String(ok.calls[0].init.body).includes(ACCESS) && !ok.calls[0].url.includes(ACCESS));
  assert.equal(await api(stubFetch(() => ({ status: 404 })).fn).revokeGrant(ACCESS), true);
  assert.equal(await api(stubFetch(() => ({ status: 500 })).fn).revokeGrant(ACCESS), false);
});

// ---------------------------------------------------------------- service
type Row = Record<string, any>;
function fakes() {
  const rows = new Map<string, Row>();
  const pick = (r: Row | undefined, select?: Record<string, boolean>) =>
    r && select ? Object.fromEntries(Object.keys(select).map((k) => [k, r[k]])) : (r ?? null);
  const find = (where: Row) =>
    where.userId
      ? rows.get(where.userId)
      : [...rows.values()].find((r) => r.githubUserId === where.githubUserId);
  const matches = (r: Row, where: Row) => Object.entries(where).every(([k, v]) => r[k] === v);
  const prisma = {
    workSubmission: { count: async () => 0 },
    githubConnection: {
      findUnique: async ({ where, select }: Row) => structuredClone(pick(find(where), select)),
      upsert: async ({ where, create, update }: Row) => {
        const clash = [...rows.values()].find(
          (r) => r.githubUserId === create.githubUserId && r.userId !== where.userId,
        );
        if (clash) {
          const { Prisma } = await import('@prisma/client');
          throw new Prisma.PrismaClientKnownRequestError('unique', {
            code: 'P2002',
            clientVersion: 'x',
          });
        }
        const cur = rows.get(where.userId);
        rows.set(where.userId, cur ? { ...cur, ...update } : { status: 'active', ...create });
      },
      updateMany: async ({ where, data }: Row) => {
        let count = 0;
        for (const r of rows.values()) if (matches(r, where)) (Object.assign(r, data), count++);
        return { count };
      },
      deleteMany: async ({ where }: Row) => {
        const had = rows.delete(where.userId);
        return { count: had ? 1 : 0 };
      },
    },
  };
  const store = new Map<string, string>();
  const redis = {
    set: async (k: string, v: string, ...args: unknown[]) => {
      if (args.includes('NX') && store.has(k)) return null;
      store.set(k, v);
      return 'OK';
    },
    get: async (k: string) => store.get(k) ?? null,
    getdel: async (k: string) => {
      const v = store.get(k) ?? null;
      store.delete(k);
      return v;
    },
    del: async (k: string) => Number(store.delete(k)),
  };
  return { rows, store, prisma, redis };
}

const ENV: Record<string, string> = {
  GITHUB_APP_CLIENT_ID: 'Iv1.client',
  GITHUB_APP_CLIENT_SECRET: 'app-secret',
  GITHUB_APP_SLUG: 'vinden-dev',
  GITHUB_APP_WEB_ORIGIN: 'http://localhost:8080',
  GITHUB_TOKEN_ENC_KEY: KEY_B64,
};
const config = (env: Record<string, string | undefined> = ENV) => ({ get: (k: string) => env[k] });

class FakeApi {
  calls: string[] = [];
  githubUser = { id: '4242', login: 'asha' };
  tokens: GithubTokens = {
    accessToken: ACCESS,
    accessTokenExpiresAt: new Date(Date.now() + 8 * 3600_000),
    refreshToken: REFRESH,
    refreshTokenExpiresAt: new Date(Date.now() + 180 * 86400_000),
  };
  refreshError: Error | null = null;
  reposError: Error | null = null;
  revokeResult = true;
  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }) {
    this.calls.push('authorize');
    return `https://github.com/login/oauth/authorize?state=${p.state}&redirect_uri=${encodeURIComponent(p.redirectUri)}`;
  }
  async exchangeCode(code: string) {
    this.calls.push(`exchange:${code}`);
    if (code === 'bad') throw new GithubCodeError('bad_verification_code');
    return this.tokens;
  }
  async getUser() {
    return this.githubUser;
  }
  async refresh(rt: string) {
    this.calls.push(`refresh:${rt}`);
    await new Promise((r) => setTimeout(r, 30));
    if (this.refreshError) throw this.refreshError;
    return {
      accessToken: 'ghu_NEW',
      accessTokenExpiresAt: new Date(Date.now() + 8 * 3600_000),
      refreshToken: 'ghr_NEW',
      refreshTokenExpiresAt: new Date(Date.now() + 180 * 86400_000),
    };
  }
  async listRepos(token: string) {
    this.calls.push(`repos:${token}`);
    if (this.reposError) throw this.reposError;
    return [
      {
        id: '1',
        fullName: 'asha/app',
        ownerLogin: 'asha',
        private: true,
        defaultBranch: 'main',
        htmlUrl: 'https://github.com/asha/app',
        pushedAt: null,
      },
    ];
  }
  async revokeGrant(token: string) {
    this.calls.push(`revoke:${token}`);
    return this.revokeResult;
  }
}

function setup(env?: Record<string, string | undefined>) {
  const f = fakes();
  const gh = new FakeApi();
  const svc = new GithubService(
    f.prisma as any,
    config(env) as any,
    f.redis as any,
    env === undefined || env === ENV ? (gh as any) : null,
  );
  return { ...f, gh, svc };
}
async function connect(s: ReturnType<typeof setup>, userId = 'user-1') {
  const { state } = await s.svc.start(userId);
  return s.svc.complete(userId, state, 'good');
}
const code = (e: unknown) => (e instanceof DomainException ? e.code : String(e));

test('connect stores encrypted tokens and status never exposes them', async () => {
  const s = setup();
  const { url, state } = await s.svc.start('user-1');
  assert.match(url, /redirect_uri=http%3A%2F%2Flocalhost%3A8080%2Fsettings%2Fgithub/);
  assert.ok(s.store.has(`github-oauth:user-1:${state}`));
  const status = await s.svc.complete('user-1', state, 'good');
  assert.deepEqual(
    { connected: status.connected, login: status.login, status: status.status },
    { connected: true, login: 'asha', status: 'active' },
  );
  assert.equal(status.installUrl, 'https://github.com/apps/vinden-dev/installations/new');
  const row = s.rows.get('user-1')!;
  assert.ok(!JSON.stringify(row).includes(ACCESS) && !JSON.stringify(row).includes(REFRESH));
  assert.equal(decryptToken(KEY, 'user-1', row.accessTokenEnc), ACCESS);
  assert.ok(!JSON.stringify(status).includes('ghu_') && !JSON.stringify(status).includes('Enc'));
});

test('state is single use and bound to the user who started it', async () => {
  const s = setup();
  const { state } = await s.svc.start('user-1');
  await assert.rejects(
    s.svc.complete('user-2', state, 'good'),
    (e) => code(e) === 'github_state_invalid',
  );
  await s.svc.complete('user-1', state, 'good');
  await assert.rejects(
    s.svc.complete('user-1', state, 'good'),
    (e) => code(e) === 'github_state_invalid',
  );
  assert.equal(s.gh.calls.filter((c) => c.startsWith('exchange')).length, 1);
});

test('a rejected code is a clear client error', async () => {
  const s = setup();
  const { state } = await s.svc.start('user-1');
  await assert.rejects(
    s.svc.complete('user-1', state, 'bad'),
    (e) => code(e) === 'github_code_invalid',
  );
  assert.equal(s.rows.size, 0);
});

test('one GitHub account backs at most one Vinden account', async () => {
  const s = setup();
  await connect(s, 'user-1');
  await assert.rejects(connect(s, 'user-2'), (e) => code(e) === 'github_account_in_use');
  assert.ok(!s.rows.has('user-2'));
  assert.ok(!s.gh.calls.some((c) => c.startsWith('revoke')), 'the shared grant is not revoked');
});

test('an expiring token is refreshed once even under concurrent requests', async () => {
  const s = setup();
  await connect(s);
  s.rows.get('user-1')!.accessTokenExpiresAt = new Date(Date.now() + 10_000); // inside the skew
  const tokens = await Promise.all([1, 2, 3].map(() => s.svc.getAccessToken('user-1')));
  assert.deepEqual(tokens, ['ghu_NEW', 'ghu_NEW', 'ghu_NEW']);
  assert.deepEqual(
    s.gh.calls.filter((c) => c.startsWith('refresh')),
    [`refresh:${REFRESH}`],
  );
  assert.equal(decryptToken(KEY, 'user-1', s.rows.get('user-1')!.refreshTokenEnc), 'ghr_NEW');
  assert.equal(s.store.has('github-refresh:user-1'), false, 'lock released');
});

test('a dead refresh token marks the connection revoked and asks to reconnect', async () => {
  const s = setup();
  await connect(s);
  s.rows.get('user-1')!.accessTokenExpiresAt = new Date(Date.now() - 1000);
  s.gh.refreshError = new GithubAuthError('bad_refresh_token');
  await assert.rejects(
    s.svc.getAccessToken('user-1'),
    (e) => code(e) === 'github_reconnect_required',
  );
  const row = s.rows.get('user-1')!;
  assert.equal(row.status, 'revoked');
  assert.equal(row.accessTokenEnc, null);
  assert.equal(row.refreshTokenEnc, null);
  assert.equal((await s.svc.status('user-1')).connected, false);
  await assert.rejects(
    s.svc.getAccessToken('user-1'),
    (e) => code(e) === 'github_reconnect_required',
  );
});

test('GitHub unavailable during refresh keeps the tokens', async () => {
  const s = setup();
  await connect(s);
  s.rows.get('user-1')!.accessTokenExpiresAt = new Date(Date.now() - 1000);
  s.gh.refreshError = new GithubUnavailableError('token http 502');
  await assert.rejects(s.svc.getAccessToken('user-1'), (e) => code(e) === 'github_unavailable');
  assert.equal(s.rows.get('user-1')!.status, 'active');
  assert.ok(s.rows.get('user-1')!.refreshTokenEnc);
});

test('repo listing: revoked access at GitHub flips the connection to reconnect', async () => {
  const s = setup();
  await connect(s);
  const ok = await s.svc.listRepos('user-1');
  assert.equal(ok.items[0].fullName, 'asha/app');
  s.gh.reposError = new GithubAuthError('http 401 /user/installations');
  await assert.rejects(s.svc.listRepos('user-1'), (e) => code(e) === 'github_reconnect_required');
  assert.equal(s.rows.get('user-1')!.status, 'revoked');
  await assert.rejects(setup().svc.listRepos('nobody'), (e) => code(e) === 'github_not_connected');
});

test('disconnect revokes at GitHub and deletes the row, even if revoke fails', async () => {
  const s = setup();
  await connect(s);
  assert.deepEqual(await s.svc.disconnect('user-1'), { disconnected: true, revokedAtGithub: true });
  assert.ok(s.gh.calls.includes(`revoke:${ACCESS}`));
  assert.equal(s.rows.size, 0);
  await connect(s);
  s.gh.revokeResult = false;
  assert.deepEqual(await s.svc.disconnect('user-1'), {
    disconnected: true,
    revokedAtGithub: false,
  });
  assert.equal(s.rows.size, 0);
  assert.deepEqual(await s.svc.disconnect('user-1'), {
    disconnected: false,
    revokedAtGithub: false,
  });
});

test('without configuration: status says so and actions return 503', async () => {
  const s = setup({});
  const st = await s.svc.status('user-1');
  assert.deepEqual(
    { configured: st.configured, connected: st.connected, installUrl: st.installUrl },
    { configured: false, connected: false, installUrl: null },
  );
  await assert.rejects(s.svc.start('user-1'), (e) => code(e) === 'github_not_configured');
});

// ---------------------------------------------------------------- config
const BASE = {
  DATABASE_URL: 'postgresql://x',
  DIRECT_DATABASE_URL: 'postgresql://x',
  REDIS_CACHE_URL: 'redis://x',
  REDIS_QUEUE_URL: 'redis://x',
  S3_BUCKET: 'b',
};
const issues = (env: Record<string, string>) => {
  const r = configSchema.safeParse({ ...BASE, ...env });
  return r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
};

test('config: GitHub App values are all or nothing and validated', () => {
  assert.deepEqual(
    issues({}).filter((p) => p.startsWith('GITHUB')),
    [],
  );
  assert.deepEqual(
    issues(ENV).filter((p) => p.startsWith('GITHUB')),
    [],
  );
  assert.ok(issues({ GITHUB_APP_CLIENT_ID: 'x' }).some((p) => p.startsWith('GITHUB')));
  assert.ok(
    issues({ ...ENV, GITHUB_TOKEN_ENC_KEY: Buffer.alloc(16).toString('base64') }).includes(
      'GITHUB_TOKEN_ENC_KEY',
    ),
  );
  assert.ok(
    issues({ ...ENV, GITHUB_APP_WEB_ORIGIN: 'http://example.com' }).includes(
      'GITHUB_APP_WEB_ORIGIN',
    ),
  );
  assert.ok(
    issues({ ...ENV, GITHUB_APP_WEB_ORIGIN: 'https://app.example.com/path' }).includes(
      'GITHUB_APP_WEB_ORIGIN',
    ),
  );
  assert.ok(
    issues({
      ...ENV,
      NODE_ENV: 'production',
      GITHUB_APP_WEB_ORIGIN: 'http://localhost:8080',
    }).includes('GITHUB_APP_WEB_ORIGIN'),
  );
  // The local Docker stack runs NODE_ENV=staging on http://localhost.
  assert.deepEqual(
    issues({ ...ENV, NODE_ENV: 'staging', GITHUB_APP_WEB_ORIGIN: 'http://localhost:8080' }).filter(
      (p) => p.startsWith('GITHUB'),
    ),
    [],
  );
  assert.deepEqual(
    issues({ ...ENV, GITHUB_APP_WEB_ORIGIN: 'https://app.example.com' }).filter((p) =>
      p.startsWith('GITHUB'),
    ),
    [],
  );
});
