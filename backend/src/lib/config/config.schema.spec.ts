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

  it('rejects a wildcard CORS origin in production', () => {
    expect(production({ CORS_ORIGINS: 'https://hatch.co.in,*' }).success).toBe(false);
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
