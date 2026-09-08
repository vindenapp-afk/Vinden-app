import { signJwt, verifyJwt } from './token.util';

const SECRET = 'unit-test-secret-at-least-32-characters-x';

describe('token.util (HS256 JWT via Web Crypto)', () => {
  it('round-trips a signed token', async () => {
    const token = await signJwt({ sub: 'local_admin', uid: 'u-1', email: 'a@b.co' }, SECRET, 3600);
    const payload = await verifyJwt(token, SECRET);
    expect(payload).toMatchObject({ sub: 'local_admin', uid: 'u-1', email: 'a@b.co', typ: 'local' });
    expect(payload!.exp).toBeGreaterThan(payload!.iat);
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await signJwt({ sub: 's', uid: 'u' }, SECRET, 3600);
    expect(await verifyJwt(token, 'a-different-secret-32-characters-long-xx')).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const token = await signJwt({ sub: 's', uid: 'u' }, SECRET, 3600);
    const [h, , s] = token.split('.');
    const forged = `${h}.${Buffer.from('{"sub":"evil","uid":"x","typ":"local","iat":0,"exp":9999999999}').toString('base64url')}.${s}`;
    expect(await verifyJwt(forged, SECRET)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const token = await signJwt({ sub: 's', uid: 'u' }, SECRET, -10);
    expect(await verifyJwt(token, SECRET)).toBeNull();
  });

  it('rejects a malformed token', async () => {
    expect(await verifyJwt('not.a.jwt', SECRET)).toBeNull();
    expect(await verifyJwt('only-one-part', SECRET)).toBeNull();
  });
});
