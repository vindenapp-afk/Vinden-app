import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { configSchema } from './config.schema';

/**
 * Guards the production-only refusals in configSchema. Each of these exists
 * because the failure mode is silent: the app boots, serves traffic, and is
 * wrong — misconfigured CORS, a dev AI token, broken media URLs, or (WS6.1) an
 * authentication bypass left on. Failing at boot is the whole point, so a
 * regression here has to break a test rather than a deployment.
 */
describe('configSchema production guards', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    DIRECT_DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_CACHE_URL: 'redis://localhost:6379',
    REDIS_QUEUE_URL: 'redis://localhost:6380',
    S3_BUCKET: 'hatch-prod',
    JWT_SECRET: 'prod-jwt-secret-that-is-32-plus-characters',
    CLOUDFRONT_DOMAIN: 'cdn.hatch.co.in',
    AI_SERVICE_URL: 'http://ai.internal:8000',
    AI_SERVICE_TOKEN: 'a-real-secret',
    SMTP_URL: 'smtp://user:pass@smtp.mail.internal:587',
    // Production requires an allowlist (the API's own public origin for mobile).
    CORS_ORIGINS: 'https://api.hatch.co.in',
  };

  const production = (overrides: Record<string, unknown> = {}) =>
    configSchema.safeParse({ ...base, NODE_ENV: 'production', ...overrides });

  it('accepts a well-formed production environment', () => {
    expect(production().success).toBe(true);
  });

  it('REFUSES to boot in production with LOAD_TEST_AUTH_BYPASS enabled', () => {
    const result = production({ LOAD_TEST_AUTH_BYPASS: 'true' });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('LOAD_TEST_AUTH_BYPASS');
  });

  it('allows LOAD_TEST_AUTH_BYPASS outside production', () => {
    const result = configSchema.safeParse({
      ...base,
      NODE_ENV: 'development',
      LOAD_TEST_AUTH_BYPASS: 'true',
    });

    expect(result.success).toBe(true);
    expect(result.data?.LOAD_TEST_AUTH_BYPASS).toBe(true);
  });

  it('defaults LOAD_TEST_AUTH_BYPASS to off', () => {
    const result = configSchema.safeParse({ ...base, NODE_ENV: 'development' });

    expect(result.success).toBe(true);
    expect(result.data?.LOAD_TEST_AUTH_BYPASS).toBe(false);
  });

  it.each(['development', 'staging', 'production'])(
    'keeps the explicit false auth bypass disabled in %s',
    (NODE_ENV) => {
      const result = configSchema.safeParse({ ...base, NODE_ENV, LOAD_TEST_AUTH_BYPASS: 'false' });
      expect(result.success).toBe(true);
      expect(result.data?.LOAD_TEST_AUTH_BYPASS).toBe(false);
    },
  );

  it.each(['false', false])('disables link previews with %s', (LINK_PREVIEW_ENABLED) => {
    const result = production({ LINK_PREVIEW_ENABLED });
    expect(result.success).toBe(true);
    expect(result.data?.LINK_PREVIEW_ENABLED).toBe(false);
  });

  it.each(['0', 'off', 'FALSE', 'typo', ''])('rejects ambiguous boolean flag %j', (value) => {
    expect(production({ LOAD_TEST_AUTH_BYPASS: value }).success).toBe(false);
    expect(production({ LINK_PREVIEW_ENABLED: value }).success).toBe(false);
  });

  it('rejects a wildcard CORS origin in staging too, but allows an explicit list', () => {
    const staging = (CORS_ORIGINS: string) =>
      configSchema.safeParse({ ...base, NODE_ENV: 'staging', CORS_ORIGINS });
    expect(staging('*').success).toBe(false);
    expect(staging('https://drz54yqbiwoeg.cloudfront.net, *').success).toBe(false);
    expect(staging('https://drz54yqbiwoeg.cloudfront.net').success).toBe(true);
    // development keeps '*' for local work
    expect(
      configSchema.safeParse({ ...base, NODE_ENV: 'development', CORS_ORIGINS: '*' }).success,
    ).toBe(true);
  });

  it('rejects a wildcard CORS origin in production', () => {
    expect(production({ CORS_ORIGINS: 'https://hatch.co.in,*' }).success).toBe(false);
  });

  // React Native sends the API's own origin on its (websocket-only) realtime
  // connection, so an empty/invalid production list would silently refuse
  // every mobile handshake. Refuse to boot instead.
  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', ' , '],
    ['only invalid entries', 'api.hatch.co.in,https://api.hatch.co.in/v1'],
  ])('refuses to boot in production when CORS_ORIGINS is %s', (_label, CORS_ORIGINS) => {
    const r = production({ CORS_ORIGINS });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path[0] === 'CORS_ORIGINS')).toBe(true);
      expect(JSON.stringify(r.error.issues)).toMatch(/API public origin/);
    }
  });

  it('accepts production with the API origin (plus web origins, invalid extras ignored)', () => {
    expect(production({ CORS_ORIGINS: 'https://api.hatch.co.in' }).success).toBe(true);
    expect(
      production({ CORS_ORIGINS: 'https://api.hatch.co.in, https://app.hatch.co.in, not-a-url' })
        .success,
    ).toBe(true);
  });

  it('staging keeps booting with no CORS_ORIGINS (closed at runtime, not a boot failure)', () => {
    expect(configSchema.safeParse({ ...base, NODE_ENV: 'staging', CORS_ORIGINS: '' }).success).toBe(
      true,
    );
  });

  it('rejects the dev AI token in production', () => {
    expect(production({ AI_SERVICE_TOKEN: 'dev-ai-service-token' }).success).toBe(false);
  });

  it('rejects the dev-default JWT_SECRET in production', () => {
    const result = production({ JWT_SECRET: 'dev-insecure-jwt-secret-change-me-0000000' });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('JWT_SECRET');
  });

  it('requires CLOUDFRONT_DOMAIN in production', () => {
    expect(production({ CLOUDFRONT_DOMAIN: undefined }).success).toBe(false);
  });
});

/**
 * The ECS task definitions inject exactly the keys listed in
 * infra/terraform/modules/ecs/variables.tf (`secret_keys`). That list once
 * drifted: it kept the removed Clerk keys and omitted JWT_SECRET / SMTP_URL, so
 * production tasks could not have started. These tests tie the Terraform list to
 * the config contract so drift fails CI instead of a deploy.
 */
describe('ECS secret key list matches the production config contract', () => {
  const variablesTf = readFileSync(
    join(__dirname, '../../../../infra/terraform/modules/ecs/variables.tf'),
    'utf8',
  );
  const block = variablesTf.slice(
    variablesTf.indexOf('variable "secret_keys"'),
    variablesTf.indexOf('variable "ai_secret_keys"') > 0
      ? variablesTf.indexOf('# hatch-ai reads its own env names')
      : undefined,
  );
  const keys = [...block.matchAll(/^\s{4}([A-Z][A-Z0-9_]+)\s*=\s*""/gm)].map((m) => m[1]);

  it('parses a non-trivial key list', () => {
    expect(keys.length).toBeGreaterThan(10);
  });

  it('names no key the application does not read (e.g. removed Clerk keys)', () => {
    // zod v3 wraps the object in a ZodEffects (superRefine); v4 keeps ZodObject.
    const anySchema = configSchema as any;
    const shape =
      anySchema.shape ?? anySchema._def?.schema?.shape ?? anySchema._zod?.def?.shape ?? {};
    const known = new Set(Object.keys(shape));
    expect(known.size).toBeGreaterThan(20);
    const unknown = keys.filter((k) => !known.has(k));
    expect(unknown).toEqual([]);
  });

  it('includes every secret the production guard refuses to default', () => {
    for (const required of [
      'DATABASE_URL',
      'DIRECT_DATABASE_URL',
      'REDIS_CACHE_URL',
      'REDIS_QUEUE_URL',
      'S3_BUCKET',
      'CLOUDFRONT_DOMAIN',
      'JWT_SECRET',
      'AI_SERVICE_URL',
      'AI_SERVICE_TOKEN',
      'SMTP_URL',
    ]) {
      expect(keys).toContain(required);
    }
  });

  it('boots a production config from the injected keys plus the task-definition env', () => {
    const injected: Record<string, string> = {
      DATABASE_URL: 'postgres://u:p@h.pooler.neon.tech/db?sslmode=require&pgbouncer=true',
      DIRECT_DATABASE_URL: 'postgres://u:p@h.neon.tech/db?sslmode=require',
      REDIS_CACHE_URL: 'rediss://cache.example:6379',
      REDIS_QUEUE_URL: 'rediss://queue.example:6379',
      S3_BUCKET: 'hatch-production-uploads',
      S3_REGION: 'ap-south-1',
      CLOUDFRONT_DOMAIN: 'cdn.hatch.co.in',
      JWT_SECRET: 'x'.repeat(48),
      AI_SERVICE_URL: 'http://hatch-ai.hatch.local:8000',
      AI_SERVICE_TOKEN: 'y'.repeat(40),
      SMTP_URL: 'smtps://user:pass@email-smtp.ap-south-1.amazonaws.com:465',
      MAIL_FROM: 'Hatch <no-reply@hatch.co.in>',
      PUSH_DRIVER: 'fcm',
      FCM_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}',
      // required in production: at least the API's public origin (mobile realtime)
      CORS_ORIGINS: 'https://api.hatch.co.in',
      // optional values are present but EMPTY (ECS requires the key to exist)
      GOOGLE_CLIENT_ID: '',
    };
    expect(keys.filter((k) => !(k in injected))).toEqual([]);

    const result = configSchema.safeParse({
      ...injected,
      // set directly by the task definition
      NODE_ENV: 'production',
      PROCESS_ROLE: 'api',
      PORT: '3000',
      METRICS_EMF: 'true',
    });
    expect(result.success).toBe(true);
  });
});

/**
 * Bootstrap admin (LocalAuthService.tryAdminLogin). ECS injects ADMIN_* into the
 * api task only when staging opts in; a blank value must read as "unset" (not
 * crash boot through `.email()`), and a malformed hash must fail boot instead of
 * silently making the admin login impossible.
 */
describe('configSchema bootstrap admin', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    DIRECT_DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_CACHE_URL: 'redis://localhost:6379',
    REDIS_QUEUE_URL: 'redis://localhost:6380',
    S3_BUCKET: 'hatch-staging-uploads',
    NODE_ENV: 'staging',
  };
  // Shape only; never a real credential.
  const wellFormedHash =
    'pbkdf2$210000$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g';
  const parse = (overrides: Record<string, unknown>) =>
    configSchema.safeParse({ ...base, ...overrides });

  it('leaves the bootstrap admin off when neither key is set', () => {
    const r = parse({});
    expect(r.success).toBe(true);
    expect(r.success && r.data.ADMIN_EMAIL).toBeUndefined();
    expect(r.success && r.data.ADMIN_PASSWORD_HASH).toBeUndefined();
  });

  it('treats blank values as unset instead of failing boot', () => {
    const r = parse({ ADMIN_EMAIL: '', ADMIN_PASSWORD_HASH: '' });
    expect(r.success).toBe(true);
    expect(r.success && r.data.ADMIN_EMAIL).toBeUndefined();
    expect(r.success && r.data.ADMIN_PASSWORD_HASH).toBeUndefined();
  });

  it('accepts a well-formed email and pbkdf2 hash', () => {
    const r = parse({ ADMIN_EMAIL: 'qa-admin@example.com', ADMIN_PASSWORD_HASH: wellFormedHash });
    expect(r.success).toBe(true);
  });

  it('accepts a hash produced by hashPassword()', async () => {
    const { hashPassword } = await import('../auth/password.util');
    expect(parse({ ADMIN_PASSWORD_HASH: await hashPassword('Str0ng!Example-Only') }).success).toBe(
      true,
    );
  });

  it('rejects an invalid admin email', () => {
    expect(parse({ ADMIN_EMAIL: 'not-an-email' }).success).toBe(false);
  });

  it.each([
    ['a plaintext password', 'Sup3r-Secret!'],
    ['a bcrypt hash', '$2b$12$abcdefghijklmnopqrstuuJr2c4oJb5S4mE8w8h0m6Xl9yQ9Q8x2'],
    ['zero iterations', 'pbkdf2$0$c2FsdA$aGFzaA'],
    ['a missing segment', 'pbkdf2$210000$c2FsdA'],
    ['non-base64url characters', 'pbkdf2$210000$c2Fs+dA==$aGFz/aA=='],
  ])('rejects %s as ADMIN_PASSWORD_HASH', (_label, value) => {
    const r = parse({ ADMIN_EMAIL: 'qa-admin@example.com', ADMIN_PASSWORD_HASH: value });
    expect(r.success).toBe(false);
    // The refusal names the key but never echoes the value.
    if (!r.success)
      expect(JSON.stringify(r.error.issues.map((i) => i.message))).not.toContain(value);
  });
});
