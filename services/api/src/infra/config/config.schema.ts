import { z } from 'zod';
import { resolveCorsPolicy } from '../http/cors';

// Environment variables are strings: Boolean('false') is true. Accept only
// explicit boolean values so misspelled security flags fail at startup.
const environmentBoolean = z.preprocess(
  (value) => (value === 'true' ? true : value === 'false' ? false : value),
  z.boolean(),
);

// A blank optional var (`ADMIN_EMAIL=` in .env, "" in a secret) means unset,
// not an invalid value that fails boot.
const blankAsUnset = (value: unknown) => (value === '' ? undefined : value);

// password.util.ts stored format: pbkdf2$<iterations>$<saltB64url>$<hashB64url>
export const PASSWORD_HASH_FORMAT = /^pbkdf2\$[1-9]\d*\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/;

export const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().default(3000),
    // GitHub App used for repository authorization (user-to-server tokens).
    // All five are set together or not at all (superRefine below); unset =
    // GitHub connect shows "not available". Values live only in .env.
    GITHUB_APP_CLIENT_ID: z.preprocess(blankAsUnset, z.string().min(1).optional()),
    GITHUB_APP_CLIENT_SECRET: z.preprocess(blankAsUnset, z.string().min(1).optional()),
    // App slug from https://github.com/apps/<slug>, used for the install link.
    GITHUB_APP_SLUG: z.preprocess(
      blankAsUnset,
      z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .optional(),
    ),
    // Web origin the OAuth callback returns to: <origin>/settings/github.
    GITHUB_APP_WEB_ORIGIN: z.preprocess(blankAsUnset, z.string().url().optional()),
    // 32 random bytes, base64. Encrypts stored GitHub tokens (AES-256-GCM).
    GITHUB_TOKEN_ENC_KEY: z.preprocess(blankAsUnset, z.string().optional()),
    // Free one-time GitHub project submissions per user (paid expansion later).
    FREE_PROJECT_LIMIT: z.coerce.number().int().min(0).max(100).default(3),
    // AI interview (blueprint 4): budget in paise (1200 = Rs 12), question and
    // duration caps. The budget is a hard ceiling enforced by reservation.
    INTERVIEW_BUDGET_PAISE: z.coerce.number().int().min(1).max(100_000).default(1200),
    INTERVIEW_MAX_QUESTIONS: z.coerce.number().int().min(1).max(20).default(6),
    INTERVIEW_MAX_DURATION_SEC: z.coerce.number().int().min(60).max(7200).default(1800),
    // Sandbox verification PROTOTYPE (sandbox-runner, compose profile
    // `sandbox`). Off by default: see docs/security/sandbox-threat-model.md.
    // Retention (blueprint 10; defaults to be confirmed by the owner/legal):
    // interview answers, transcripts and sandbox output are cleared after the
    // first; whole assessment reports are deleted after the second.
    INTERVIEW_TRANSCRIPT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(180),
    ASSESSMENT_REPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(730),
    SANDBOX_ENABLED: environmentBoolean.default(false),
    SANDBOX_RUNNER_URL: z.string().url().default('http://sandbox-runner:8100'),
    SANDBOX_SERVICE_TOKEN: z.string().min(1).default('dev-sandbox-token'),

    // Stage 10: one image, two ECS services. `api` serves HTTP/WS and registers
    // NO BullMQ workers; `worker` runs the workers (+ health/metrics) and no
    // public traffic; `all` (the default — dev/CI/testcontainers) does both.
    // Lets HTTP load and queue backlog autoscale independently on AWS.
    PROCESS_ROLE: z.enum(['api', 'worker', 'all']).default('all'),

    // DB — RDS PostgreSQL (staging/prod) or local Postgres (dev)
    DATABASE_URL: z.string(),
    DIRECT_DATABASE_URL: z.string(),

    // Redis (two instances)
    REDIS_CACHE_URL: z.string(),
    REDIS_QUEUE_URL: z.string(),

    // S3 / Object Storage. Static keys are OPTIONAL: on AWS the ECS task role
    // supplies credentials via the SDK's default provider chain, so prod task
    // defs omit both keys entirely. MinIO (S3_ENDPOINT set) has no such chain —
    // the refine below makes missing keys a boot failure in that case.
    S3_BUCKET: z.string(),
    S3_REGION: z.string().default('ap-south-1'),
    S3_ENDPOINT: z.string().optional(), // MinIO locally
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    CLOUDFRONT_DOMAIN: z.string().optional(),

    // Browser CORS allowlist, comma-separated origins. Unset in production =
    // no cross-origin browser access (the native mobile app never sends an
    // Origin header, so it is unaffected). Unset in dev = allow all.
    CORS_ORIGINS: z.string().optional(),

    // Auth — local session tokens (email/password admin now, Google later).
    // JWT_SECRET signs them (HS256, src/infra/auth). Name matches the var already
    // set in test/setup/test-containers.ts. The superRefine below refuses the
    // dev default in production (mirrors AI_SERVICE_TOKEN).
    JWT_SECRET: z.string().min(32).default('dev-insecure-jwt-secret-change-me-0000000'),
    // Session lifetime. Sessions slide: an authenticated HTTP request in the last
    // quarter of the lifetime returns a fresh token (X-Session-Token) and extends
    // the server-side session, so an active user never re-logs-in while an
    // abandoned or stolen token expires within this window. Revocation
    // (logout / session list) is independent of this value.
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    // Bootstrap admin (LocalAuthService): login is enabled only when BOTH are
    // set. A malformed hash fails boot instead of silently never matching.
    ADMIN_EMAIL: z.preprocess(blankAsUnset, z.string().email().optional()),
    ADMIN_PASSWORD_HASH: z.preprocess(
      blankAsUnset,
      z
        .string()
        .regex(
          PASSWORD_HASH_FORMAT,
          'ADMIN_PASSWORD_HASH must be a pbkdf2$<iterations>$<salt>$<hash> value from hashPassword()',
        )
        .optional(),
    ),
    // Google Sign-In (optional): the OAuth client id the frontend renders the
    // GSI button with and the backend verifies the ID token's `aud` against.
    GOOGLE_CLIENT_ID: z.string().optional(),

    // Email/password signup OTP delivery (EmailAuthService). Defaults to the
    // local MailHog container (infra/docker/docker-compose.yml) — same
    // localhost-default-refused-in-prod shape as AI_SERVICE_URL below.
    SMTP_URL: z.string().default('smtp://localhost:1025'),
    MAIL_FROM: z.string().default('Hatch <no-reply@hatch.local>'),

    // Observability
    OTEL_SERVICE_NAME: z.string().default('hatch-api'),
    // Stage 10: when set, tracing.ts ships spans via OTLP HTTP (ADOT/Tempo);
    // unset keeps the pre-Stage-10 behavior (console in dev, no-op in prod).
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
    SENTRY_DSN: z.string().optional(),
    // Stage 10: Prometheus /metrics listens on its OWN port so the ALB/public
    // API surface never exposes it (scraped over the private network only).
    METRICS_PORT: z.coerce.number().default(9464),
    // ECS: also emit queue depth as CloudWatch Embedded Metric Format log lines
    // (namespace Hatch/Queues) so worker autoscaling can follow backlog.
    METRICS_EMF: environmentBoolean.default(false),

    // AI service (unified resume + vinden sidecar). AI_SERVICE_TOKEN must match
    // the sidecar's SERVICE_TOKEN. The dev defaults below are refused in
    // production by the superRefine — a deploy that forgets them fails at boot
    // instead of silently calling localhost with the dev token.
    AI_SERVICE_URL: z.string().default('http://localhost:8000'),
    AI_SERVICE_TOKEN: z.string().default('dev-ai-service-token'),
    // Job matching. Recorded on every stored vector so a model swap is
    // detectable; must match the sidecar's `pinecone_embed_model`. The API key
    // itself lives ONLY in the sidecar — Nest never sees it.
    EMBED_MODEL: z.string().default('llama-text-embed-v2'),
    // Recall cap: how many filtered jobs get re-ranked per feed page. Raise
    // only alongside a plan for the extra vector reads.
    MATCH_POOL_SIZE: z.coerce.number().int().min(50).max(2000).default(400),

    // Stage 10 (WS6.1): lets the k6 suite authenticate without minting real
    // session tokens — `Bearer loadtest:<auth subject>` resolves straight to
    // that user, so a 5k-VU run measures the API, not token issuance.
    //
    // This is a genuine authentication bypass. The superRefine below makes
    // NODE_ENV=production + this flag a BOOT FAILURE, so the one image we ship
    // physically cannot start with it on — the guard is enforced by config, not
    // by remembering to unset an env var.
    LOAD_TEST_AUTH_BYPASS: environmentBoolean.default(false),
  })
  .superRefine((env, ctx) => {
    const githubKeys = [
      'GITHUB_APP_CLIENT_ID',
      'GITHUB_APP_CLIENT_SECRET',
      'GITHUB_APP_SLUG',
      'GITHUB_APP_WEB_ORIGIN',
      'GITHUB_TOKEN_ENC_KEY',
    ] as const;
    const githubSet = githubKeys.filter((k) => env[k] !== undefined);
    if (githubSet.length > 0 && githubSet.length < githubKeys.length) {
      ctx.addIssue({
        code: 'custom',
        path: [githubKeys.find((k) => env[k] === undefined) as string],
        message: `GitHub App config is partial: set all of ${githubKeys.join(', ')} or none`,
      });
    }
    if (
      env.GITHUB_TOKEN_ENC_KEY !== undefined &&
      Buffer.from(env.GITHUB_TOKEN_ENC_KEY, 'base64').length !== 32
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['GITHUB_TOKEN_ENC_KEY'],
        message: 'GITHUB_TOKEN_ENC_KEY must be 32 random bytes, base64-encoded',
      });
    }
    if (env.GITHUB_APP_WEB_ORIGIN !== undefined) {
      const origin = new URL(env.GITHUB_APP_WEB_ORIGIN);
      const local = origin.hostname === 'localhost' || origin.hostname === '127.0.0.1';
      // The local Docker stack runs NODE_ENV=staging on http://localhost, so
      // plain http is refused only in production (and never off localhost).
      const production = env.NODE_ENV === 'production';
      if (
        origin.pathname !== '/' ||
        origin.search ||
        origin.hash ||
        origin.username ||
        (origin.protocol !== 'https:' && (production || !local))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['GITHUB_APP_WEB_ORIGIN'],
          message:
            'GITHUB_APP_WEB_ORIGIN must be a bare origin, https (http only for localhost outside production)',
        });
      }
    }

    // MinIO (dev/CI) cannot use the AWS credential provider chain — static keys
    // are mandatory whenever a custom S3 endpoint is configured.
    if (env.S3_ENDPOINT && (!env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_ACCESS_KEY_ID'],
        message:
          'S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY are required when S3_ENDPOINT (MinIO) is set',
      });
    }

    // Deployed environments list explicit origins; '*' would re-open CORS for
    // every site (infra/http/cors.ts also fails closed on it, defensively).
    if (
      (env.NODE_ENV === 'staging' || env.NODE_ENV === 'production') &&
      env.CORS_ORIGINS?.split(',').some((o) => o.trim() === '*')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: `CORS_ORIGINS must not contain "*" in ${env.NODE_ENV} — list explicit origins`,
      });
    } else if (
      env.NODE_ENV === 'production' &&
      resolveCorsPolicy({ NODE_ENV: env.NODE_ENV, CORS_ORIGINS: env.CORS_ORIGINS }).mode !==
        'allowlist'
    ) {
      // Production needs a real list: React Native WebSocket clients send the
      // API's own origin as `Origin` (and the app is websocket-only), so an
      // empty/invalid list would boot "healthy" with mobile realtime refused.
      // Failing the deploy is louder and safer than that silent outage.
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message:
          'CORS_ORIGINS must list at least one valid origin in production — include the API public origin (mobile realtime sends it) and any web origins',
      });
    }

    if (env.NODE_ENV === 'production') {
      // Refuse to boot rather than serve traffic with authentication disabled.
      if (env.SANDBOX_ENABLED) {
        ctx.addIssue({
          code: 'custom',
          path: ['SANDBOX_ENABLED'],
          message:
            'SANDBOX_ENABLED is a local prototype: the runner holds the Docker socket and runc shares the host kernel (docs/security/sandbox-threat-model.md)',
        });
      }
      if (env.LOAD_TEST_AUTH_BYPASS) {
        ctx.addIssue({
          code: 'custom',
          path: ['LOAD_TEST_AUTH_BYPASS'],
          message:
            'LOAD_TEST_AUTH_BYPASS must never be enabled in production — it disables session-token verification',
        });
      }
      if (env.AI_SERVICE_TOKEN === 'dev-ai-service-token') {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_SERVICE_TOKEN'],
          message:
            'AI_SERVICE_TOKEN is still the dev default in production — set the shared secret',
        });
      }
      if (env.JWT_SECRET === 'dev-insecure-jwt-secret-change-me-0000000') {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET is still the dev default in production — set a strong random secret',
        });
      }
      if (env.AI_SERVICE_URL.includes('localhost')) {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_SERVICE_URL'],
          message: 'AI_SERVICE_URL points at localhost in production — set the Cloud Map DNS name',
        });
      }
      if (env.SMTP_URL.includes('localhost')) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_URL'],
          message: 'SMTP_URL points at localhost (MailHog) in production — set a real SMTP relay',
        });
      }
      // The production bucket is private (Block Public Access on) and readable
      // only by CloudFront via OAC. Without a CDN
      // domain, getCdnUrl() falls back to a direct S3 URL that returns 403 for
      // every image, so a missing value is total media failure, not degraded
      // delivery. Fail at boot rather than serve a feed of broken images.
      if (!env.CLOUDFRONT_DOMAIN) {
        ctx.addIssue({
          code: 'custom',
          path: ['CLOUDFRONT_DOMAIN'],
          message:
            'CLOUDFRONT_DOMAIN is required in production — the uploads bucket is private (CloudFront OAC), so direct S3 URLs 403',
        });
      }
      // A scheme here would produce "https://https://cdn…/key" — getCdnUrl
      // prepends the scheme itself. Same for a trailing slash (double slash).
      if (env.CLOUDFRONT_DOMAIN && /^https?:\/\//i.test(env.CLOUDFRONT_DOMAIN)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CLOUDFRONT_DOMAIN'],
          message: 'CLOUDFRONT_DOMAIN must be a bare hostname (cdn.hatch.co.in), not a URL',
        });
      }
      if (env.CLOUDFRONT_DOMAIN?.endsWith('/')) {
        ctx.addIssue({
          code: 'custom',
          path: ['CLOUDFRONT_DOMAIN'],
          message: 'CLOUDFRONT_DOMAIN must not have a trailing slash',
        });
      }
      // S3_ENDPOINT is the MinIO switch; in production it would point the SDK
      // (and getCdnUrl's fallback) at a dev endpoint.
      if (env.S3_ENDPOINT) {
        ctx.addIssue({
          code: 'custom',
          path: ['S3_ENDPOINT'],
          message: 'S3_ENDPOINT must be unset in production — it selects MinIO instead of AWS S3',
        });
      }
    }
  });

export type AppConfig = z.infer<typeof configSchema>;
