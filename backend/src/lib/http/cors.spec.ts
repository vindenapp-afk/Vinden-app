import 'reflect-metadata';
import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WebSocketGateway } from '@nestjs/websockets';
import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import {
  CorsPolicy,
  describeCorsPolicy,
  httpCorsOptions,
  isOriginAllowed,
  normalizeOrigin,
  resolveCorsPolicy,
  socketIoCorsOptions,
} from './cors';
import { RealtimeGateway } from '../../modules/realtime/realtime.gateway';

const STAGING = 'https://drz54yqbiwoeg.cloudfront.net';
const EVIL = 'https://evil.example';

describe('resolveCorsPolicy', () => {
  it('builds an allowlist from the current staging secret value', () => {
    const p = resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: STAGING });
    expect(p).toEqual({ mode: 'allowlist', origins: new Set([STAGING]), ignored: 0 });
  });

  it('trims, normalises and de-duplicates entries', () => {
    const p = resolveCorsPolicy({
      NODE_ENV: 'production',
      CORS_ORIGINS: ` ${STAGING}/ , ${STAGING},HTTPS://App.Example.com:443 `,
    });
    expect(p.mode).toBe('allowlist');
    expect(p.mode === 'allowlist' && [...p.origins].sort()).toEqual(
      ['https://app.example.com', STAGING].sort(),
    );
  });

  it.each(['staging', 'production'])(
    '%s fails closed when CORS_ORIGINS is missing or blank',
    (NODE_ENV) => {
      expect(resolveCorsPolicy({ NODE_ENV })).toMatchObject({
        mode: 'closed',
        reason: 'not-configured',
      });
      expect(resolveCorsPolicy({ NODE_ENV, CORS_ORIGINS: ' , ' })).toMatchObject({
        mode: 'closed',
        reason: 'not-configured',
      });
    },
  );

  it.each(['staging', 'production'])(
    '%s fails closed on a wildcard, even mixed with valid origins',
    (NODE_ENV) => {
      expect(resolveCorsPolicy({ NODE_ENV, CORS_ORIGINS: '*' })).toMatchObject({
        mode: 'closed',
        reason: 'wildcard',
      });
      expect(resolveCorsPolicy({ NODE_ENV, CORS_ORIGINS: `${STAGING},*` })).toMatchObject({
        mode: 'closed',
        reason: 'wildcard',
      });
    },
  );

  it.each(['staging', 'production'])('%s fails closed when every entry is invalid', (NODE_ENV) => {
    const p = resolveCorsPolicy({
      NODE_ENV,
      CORS_ORIGINS: 'drz54yqbiwoeg.cloudfront.net,https://x.example/path,ftp://x.example',
    });
    expect(p).toMatchObject({ mode: 'closed', reason: 'invalid', ignored: 3 });
  });

  it('keeps valid entries and counts ignored ones', () => {
    expect(
      resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: `${STAGING},not a url` }),
    ).toMatchObject({ mode: 'allowlist', ignored: 1 });
  });

  it.each([undefined, 'development', 'test'])(
    'NODE_ENV=%s with no list stays open for local work',
    (NODE_ENV) => {
      expect(resolveCorsPolicy({ NODE_ENV })).toEqual({ mode: 'open-dev' });
      expect(resolveCorsPolicy({ NODE_ENV, CORS_ORIGINS: '*' })).toEqual({ mode: 'open-dev' });
    },
  );

  it('development with a list uses the list (not open)', () => {
    expect(
      resolveCorsPolicy({ NODE_ENV: 'development', CORS_ORIGINS: 'http://localhost:5173' }).mode,
    ).toBe('allowlist');
  });
});

describe('normalizeOrigin / isOriginAllowed', () => {
  it.each([
    [STAGING, STAGING],
    [`${STAGING}/`, STAGING],
    ['http://localhost:5173', 'http://localhost:5173'],
    ['https://user:pw@x.example', null],
    ['https://x.example/app', null],
    ['https://x.example?q=1', null],
    ['null', null],
    ['', null],
  ])('%j -> %j', (input, out) => expect(normalizeOrigin(input)).toBe(out));

  const allow = resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: STAGING });
  it('allows only the exact listed origin', () => {
    expect(isOriginAllowed(allow, STAGING)).toBe(true);
    expect(isOriginAllowed(allow, EVIL)).toBe(false);
    expect(isOriginAllowed(allow, 'http://drz54yqbiwoeg.cloudfront.net')).toBe(false); // scheme matters
    expect(isOriginAllowed(allow, 'https://drz54yqbiwoeg.cloudfront.net.evil.example')).toBe(false);
    expect(isOriginAllowed(allow, 'null')).toBe(false);
  });
  it('closed allows nothing; open-dev allows anything', () => {
    expect(isOriginAllowed({ mode: 'closed', reason: 'not-configured', ignored: 0 }, STAGING)).toBe(
      false,
    );
    expect(isOriginAllowed({ mode: 'open-dev' }, EVIL)).toBe(true);
  });
  it('httpCorsOptions is null when closed (no CORS middleware at all)', () => {
    expect(httpCorsOptions({ mode: 'closed', reason: 'wildcard', ignored: 1 })).toBeNull();
  });
});

describe('describeCorsPolicy (boot log line)', () => {
  const describeFor = (NODE_ENV: string, CORS_ORIGINS?: string) =>
    describeCorsPolicy(resolveCorsPolicy({ NODE_ENV, CORS_ORIGINS }));
  it('names the allowlisted origins and counts only genuinely invalid entries', () => {
    expect(describeFor('staging', STAGING)).toBe(`CORS: allowlist [${STAGING}]`);
    expect(describeFor('staging', `${STAGING},not a url`)).toBe(
      `CORS: allowlist [${STAGING}] (1 invalid ignored)`,
    );
  });
  it('reports why it is closed without miscounting valid origins as invalid', () => {
    expect(describeFor('staging', `${STAGING},*`)).toBe('CORS: closed (wildcard)');
    expect(describeFor('production')).toBe('CORS: closed (not-configured)');
    expect(describeFor('staging', 'nope')).toBe('CORS: closed (invalid, 1 invalid entry ignored)');
  });
  it('never echoes an invalid entry back into the log', () => {
    expect(describeFor('staging', `${STAGING},javascript:alert(1)`)).not.toMatch(/javascript/);
  });
});

describe('RealtimeGateway uses the shared policy', () => {
  it('is decorated with the Socket.IO allowRequest + cors from lib/http/cors', () => {
    const opts = Reflect.getMetadata(GATEWAY_OPTIONS, RealtimeGateway);
    expect(typeof opts.allowRequest).toBe('function');
    expect(typeof opts.cors.origin).toBe('function');
    expect(opts.cors.origin).not.toBe('*');
  });
});

// ── Real HTTP + Socket.IO servers wired exactly like main.ts / the gateway ──

let policy: CorsPolicy = resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: STAGING });

@Controller()
class PingController {
  @Get('ping')
  ping() {
    return { ok: true };
  }
}

@WebSocketGateway(socketIoCorsOptions(() => policy))
class TestGateway {}

@Module({ controllers: [PingController], providers: [TestGateway] })
class TestModule {}

async function boot(p: CorsPolicy): Promise<{ app: INestApplication; url: string }> {
  policy = p;
  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  const opts = httpCorsOptions(p);
  if (opts) app.enableCors(opts);
  await app.listen(0, '127.0.0.1');
  return { app, url: await app.getUrl() };
}

const wsConnect = (url: string, origin?: string) =>
  new Promise<string>((resolve) => {
    const s = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      timeout: 5000,
      extraHeaders: origin ? { Origin: origin } : {},
    });
    s.on('connect', () => {
      s.close();
      resolve('connected');
    });
    s.on('connect_error', (e) => {
      s.close();
      resolve(`refused: ${e.message}`);
    });
  });

describe('HTTP + Socket.IO with the staging allowlist', () => {
  let app: INestApplication;
  let url: string;
  beforeAll(
    async () =>
      ({ app, url } = await boot(
        resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: STAGING }),
      )),
  );
  afterAll(async () => app.close());

  it('preflight from the approved origin echoes it (never *)', async () => {
    const r = await request(app.getHttpServer())
      .options('/ping')
      .set('Origin', STAGING)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(r.status).toBe(204);
    expect(r.headers['access-control-allow-origin']).toBe(STAGING);
    expect(r.headers['vary']).toMatch(/Origin/);
  });

  it('preflight from an unapproved origin gets no allow-origin header', async () => {
    const r = await request(app.getHttpServer())
      .options('/ping')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'GET');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('simple GET: approved origin readable, unapproved origin not', async () => {
    const ok = await request(app.getHttpServer()).get('/ping').set('Origin', STAGING);
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe(STAGING);
    expect(ok.headers['access-control-expose-headers']).toMatch(/X-Session-Token/);
    const bad = await request(app.getHttpServer()).get('/ping').set('Origin', EVIL);
    expect(bad.status).toBe(200); // CORS limits browser reads; it does not block the server
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('a request without Origin works and gets no CORS headers', async () => {
    const r = await request(app.getHttpServer()).get('/ping');
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('Socket.IO polling handshake: approved origin accepted, unapproved refused (403)', async () => {
    const ok = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', STAGING);
    expect(ok.status).toBe(200);
    expect(ok.text).toMatch(/^0\{"sid"/);
    expect(ok.headers['access-control-allow-origin']).toBe(STAGING);
    const bad = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', EVIL);
    expect(bad.status).toBe(403);
    expect(bad.text).not.toMatch(/"sid"/);
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('Socket.IO polling without Origin (same-origin GET / native client) is accepted', async () => {
    const r = await request(app.getHttpServer()).get('/socket.io/?EIO=4&transport=polling');
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('Socket.IO websocket transport: approved origin connects, unapproved is refused', async () => {
    expect(await wsConnect(url, STAGING)).toBe('connected');
    expect(await wsConnect(url, EVIL)).toMatch(/^refused/);
    expect(await wsConnect(url)).toBe('connected'); // no Origin (native app)
  });
});

describe('HTTP + Socket.IO fail closed when staging has no allowlist', () => {
  let app: INestApplication;
  let url: string;
  beforeAll(
    async () =>
      ({ app, url } = await boot(resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: '' }))),
  );
  afterAll(async () => app.close());

  it('no CORS headers for any origin and preflight is not granted', async () => {
    const pre = await request(app.getHttpServer())
      .options('/ping')
      .set('Origin', STAGING)
      .set('Access-Control-Request-Method', 'GET');
    expect(pre.headers['access-control-allow-origin']).toBeUndefined();
    const get = await request(app.getHttpServer()).get('/ping').set('Origin', EVIL);
    expect(get.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('browser Socket.IO handshakes from any origin are refused', async () => {
    const r = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', STAGING);
    expect(r.status).toBe(403);
    expect(await wsConnect(url, EVIL)).toMatch(/^refused/);
  });
});

describe('wildcard config in staging is treated as closed', () => {
  let app: INestApplication;
  beforeAll(
    async () =>
      ({ app } = await boot(resolveCorsPolicy({ NODE_ENV: 'staging', CORS_ORIGINS: '*' }))),
  );
  afterAll(async () => app.close());

  it('never answers with Access-Control-Allow-Origin: *', async () => {
    const r = await request(app.getHttpServer()).get('/ping').set('Origin', EVIL);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
    const s = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', EVIL);
    expect(s.status).toBe(403);
  });
});

describe('development with no list keeps the open local behaviour', () => {
  let app: INestApplication;
  beforeAll(async () => ({ app } = await boot(resolveCorsPolicy({ NODE_ENV: 'development' }))));
  afterAll(async () => app.close());

  it('HTTP and Socket.IO accept any origin', async () => {
    const r = await request(app.getHttpServer())
      .get('/ping')
      .set('Origin', 'http://localhost:5173');
    expect(r.headers['access-control-allow-origin']).toBe('*');
    const s = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', 'http://localhost:5173');
    expect(s.status).toBe(200);
  });
});
