import { Logger } from '@nestjs/common';
import { StorageService } from './storage.service';
import { HatchConfigService } from '../config/config.service';
import { configSchema } from '../config/config.schema';

/**
 * getCdnUrl is the single source of media display URLs. Feed/content/company/
 * jobs all derive from storage_key at read time rather than trusting the
 * media_assets.cdn_url column, which is frozen at presign time and rots when
 * the origin host changes (local MinIO rides the machine's DHCP LAN IP).
 *
 * These lock the invariant that makes read-time derivation safe in production:
 * the presign writer (media.service) stores getCdnUrl(storageKey), so deriving
 * with the same config reproduces the stored string byte-for-byte.
 */
describe('StorageService.getCdnUrl', () => {
  const svc = (env: Record<string, string | undefined>) =>
    new StorageService({ get: (k: string) => env[k] } as unknown as HatchConfigService);

  const KEY = 'post_media/user-1/asset-1.png';

  it('prefers CloudFront when CLOUDFRONT_DOMAIN is set (production)', () => {
    const s = svc({
      CLOUDFRONT_DOMAIN: 'cdn.hatch.app',
      S3_BUCKET: 'hatch-uploads',
      S3_REGION: 'ap-south-1',
    });
    expect(s.getCdnUrl(KEY)).toBe(`https://cdn.hatch.app/${KEY}`);
  });

  it('falls back to the direct S3 URL when no CDN domain is configured', () => {
    const s = svc({ S3_BUCKET: 'hatch-uploads', S3_REGION: 'ap-south-1' });
    expect(s.getCdnUrl(KEY)).toBe(`https://hatch-uploads.s3.ap-south-1.amazonaws.com/${KEY}`);
  });

  it('uses the MinIO endpoint locally (path-style)', () => {
    const s = svc({
      S3_ENDPOINT: 'http://192.168.0.103:9000',
      S3_BUCKET: 'hatch-uploads',
      S3_REGION: 'ap-south-1',
    });
    expect(s.getCdnUrl(KEY)).toBe(`http://192.168.0.103:9000/hatch-uploads/${KEY}`);
  });

  it('is deterministic for a given key + config — derived equals what presign stored', () => {
    const env = { CLOUDFRONT_DOMAIN: 'cdn.hatch.app', S3_BUCKET: 'b', S3_REGION: 'r' };
    // The value media.service persists at presign time...
    const storedAtPresign = svc(env).getCdnUrl(KEY);
    // ...and the value the feed derives at read time, from a fresh instance.
    expect(svc(env).getCdnUrl(KEY)).toBe(storedAtPresign);
  });

  it('CloudFront wins over a stale MinIO endpoint left in the environment', () => {
    const s = svc({
      CLOUDFRONT_DOMAIN: 'cdn.hatch.app',
      S3_ENDPOINT: 'http://192.168.0.100:9000',
      S3_BUCKET: 'hatch-uploads',
      S3_REGION: 'ap-south-1',
    });
    expect(s.getCdnUrl(KEY)).toBe(`https://cdn.hatch.app/${KEY}`);
  });

  describe('boot logging', () => {
    it('warns when falling back to direct S3 (403s against a private bucket)', () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      svc({ S3_BUCKET: 'b', S3_REGION: 'r' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('direct S3, no CDN'));
      warn.mockRestore();
    });

    it('logs the CloudFront origin without warning', () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      svc({ CLOUDFRONT_DOMAIN: 'cdn.hatch.app', S3_BUCKET: 'b', S3_REGION: 'r' });
      expect(log).toHaveBeenCalledWith(expect.stringContaining('CloudFront'));
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
      log.mockRestore();
    });
  });
});

/**
 * The production guards in config.schema — a missing CLOUDFRONT_DOMAIN makes
 * every image 403 against the OAC-private bucket, so the app must refuse to boot
 * rather than serve a broken feed.
 */
describe('configSchema production media guards', () => {
  const base = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@h:5432/d',
    DIRECT_DATABASE_URL: 'postgresql://u:p@h:5432/d',
    REDIS_CACHE_URL: 'redis://h:6379',
    REDIS_QUEUE_URL: 'redis://h:6380',
    S3_BUCKET: 'hatch-uploads-prod',
    S3_REGION: 'ap-south-1',
    JWT_SECRET: 'prod-jwt-secret-that-is-32-plus-characters',
    AI_SERVICE_URL: 'http://hatch-ai.hatch.local:8000',
    AI_SERVICE_TOKEN: 'a-real-token',
    CLOUDFRONT_DOMAIN: 'cdn.hatch.co.in',
    SMTP_URL: 'smtp://user:pass@smtp.mail.internal:587',
    // Required in production (docs/deployment/aws-archive.md): at least the API's public origin.
    CORS_ORIGINS: 'https://api.hatch.co.in',
  };
  const issues = (over: Record<string, unknown>) => {
    const r = configSchema.safeParse({ ...base, ...over });
    return r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
  };

  it('accepts the documented production storage config (docs/deployment/aws-archive.md)', () => {
    expect(issues({})).toEqual([]);
  });

  it('refuses to boot without CLOUDFRONT_DOMAIN', () => {
    expect(issues({ CLOUDFRONT_DOMAIN: undefined })).toContain('CLOUDFRONT_DOMAIN');
  });

  it('rejects a CLOUDFRONT_DOMAIN with a scheme (would emit https://https://…)', () => {
    expect(issues({ CLOUDFRONT_DOMAIN: 'https://cdn.hatch.co.in' })).toContain('CLOUDFRONT_DOMAIN');
  });

  it('rejects a trailing slash (would emit a double slash)', () => {
    expect(issues({ CLOUDFRONT_DOMAIN: 'cdn.hatch.co.in/' })).toContain('CLOUDFRONT_DOMAIN');
  });

  it('rejects S3_ENDPOINT in production (that is the MinIO switch)', () => {
    expect(
      issues({
        S3_ENDPOINT: 'http://192.168.0.103:9000',
        S3_ACCESS_KEY_ID: 'k',
        S3_SECRET_ACCESS_KEY: 's',
      }),
    ).toContain('S3_ENDPOINT');
  });

  it('leaves development unconstrained (MinIO, no CDN)', () => {
    const r = configSchema.safeParse({
      ...base,
      NODE_ENV: 'development',
      CLOUDFRONT_DOMAIN: undefined,
      S3_ENDPOINT: 'http://192.168.0.103:9000',
      S3_ACCESS_KEY_ID: 'minioadmin',
      S3_SECRET_ACCESS_KEY: 'minioadmin',
    });
    expect(r.success).toBe(true);
  });
});

describe('StorageService.headObject', () => {
  const build = (send: jest.Mock) => {
    const svc = new StorageService({
      get: (k: string) => ({ S3_BUCKET: 'b', S3_REGION: 'r' })[k as 'S3_BUCKET'],
    } as unknown as HatchConfigService);
    (svc as unknown as { s3: { send: jest.Mock } }).s3 = { send };
    return svc;
  };

  it('returns metadata for an existing object', async () => {
    const svc = build(jest.fn().mockResolvedValue({ ContentType: 'image/png', ContentLength: 12 }));
    await expect(svc.headObject('k')).resolves.toEqual({
      contentType: 'image/png',
      contentLength: 12,
    });
  });

  it.each([
    ['NotFound', {}],
    ['NoSuchKey', {}],
    ['Whatever', { $metadata: { httpStatusCode: 404 } }],
  ])('returns null when the object does not exist (%s)', async (name, extra) => {
    const svc = build(jest.fn().mockRejectedValue(Object.assign(new Error('nf'), { name }, extra)));
    await expect(svc.headObject('k')).resolves.toBeNull();
  });

  it('REGRESSION: rethrows when storage cannot be reached — "could not check" is not "not found"', async () => {
    const svc = build(
      jest.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'TimeoutError' })),
    );
    await expect(svc.headObject('k')).rejects.toThrow('x');
  });

  it('rethrows access-denied rather than reporting a missing object', async () => {
    const err = Object.assign(new Error('denied'), {
      name: 'AccessDenied',
      $metadata: { httpStatusCode: 403 },
    });
    await expect(build(jest.fn().mockRejectedValue(err)).headObject('k')).rejects.toThrow('denied');
  });
});
