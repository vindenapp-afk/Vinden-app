import { isBlockedIp, assertPublicHttpUrl } from './ssrf';

describe('SSRF guard', () => {
  describe('isBlockedIp', () => {
    it.each([
      '127.0.0.1', // loopback
      '10.0.0.5', // private
      '172.16.0.1', // private
      '172.31.255.255', // private
      '192.168.1.1', // private
      '169.254.169.254', // link-local / cloud metadata
      '100.64.0.1', // CGNAT
      '0.0.0.0', // unspecified
      '224.0.0.1', // multicast
      '::1', // v6 loopback
      'fe80::1', // v6 link-local
      'fd00::1', // v6 unique-local
      '::ffff:127.0.0.1', // v4-mapped loopback
      'not-an-ip',
      '0:0:0:0:0:0:0:1', // expanded loopback
      '::ffff:7f00:1', // v4-mapped loopback, hex form (what WHATWG URL emits)
      '::ffff:a9fe:a9fe', // v4-mapped metadata endpoint, hex form
      '64:ff9b::7f00:1', // NAT64 → 127.0.0.1
      '64:ff9b::169.254.169.254', // NAT64 → metadata endpoint
      '2002:7f00:1::', // 6to4 → 127.0.0.1
      '2001:0:4136:e378:8000:63bf:3fff:fdd2', // Teredo
      '2001:db8::1', // documentation
      'febf::1', // link-local upper edge of fe80::/10
      '198.18.0.1', // benchmarking range
      '198.19.255.255',
    ])('blocks %s', (ip) => {
      expect(isBlockedIp(ip)).toBe(true);
    });

    it.each([
      '8.8.8.8',
      '1.1.1.1',
      '93.184.216.34',
      '2606:4700:4700::1111',
      '2001:4860:4860::8888',
      '::ffff:808:808', // v4-mapped 8.8.8.8
      '64:ff9b::808:808', // NAT64 → 8.8.8.8
      '198.20.0.1',
    ])('allows public %s', (ip) => {
      expect(isBlockedIp(ip)).toBe(false);
    });
  });

  describe('assertPublicHttpUrl', () => {
    it('rejects non-http(s) schemes', async () => {
      await expect(assertPublicHttpUrl('ftp://example.com')).rejects.toThrow('blocked_scheme');
      await expect(assertPublicHttpUrl('file:///etc/passwd')).rejects.toThrow('blocked_scheme');
    });

    it('rejects a literal private-IP host without a DNS lookup', async () => {
      await expect(assertPublicHttpUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(
        'blocked_ip',
      );
      await expect(assertPublicHttpUrl('http://127.0.0.1:8080/')).rejects.toThrow('blocked_ip');
    });

    it('rejects bracketed IPv6 literal hosts that point at internal addresses', async () => {
      for (const u of [
        'http://[::1]/',
        'http://[::ffff:127.0.0.1]/',
        'http://[::ffff:169.254.169.254]/latest/meta-data',
        'http://[fd00::1]:8080/',
      ]) {
        await expect(assertPublicHttpUrl(u)).rejects.toThrow('blocked_ip');
      }
    });

    it('allows a public bracketed IPv6 literal without a DNS lookup', async () => {
      const url = await assertPublicHttpUrl('https://[2606:4700:4700::1111]/');
      expect(url.protocol).toBe('https:');
    });

    it('rejects a malformed URL', async () => {
      await expect(assertPublicHttpUrl('not a url')).rejects.toThrow('invalid_url');
    });
  });
});

describe('connect-time DNS pinning (rebinding defence)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const http = require('node:http') as typeof import('node:http');
  const { safeLookup, guardedFetch } = jest.requireActual('./ssrf') as typeof import('./ssrf');

  const lookup = (host: string, all = false) =>
    new Promise<{ err: NodeJS.ErrnoException | null; address: unknown }>((resolve) => {
      safeLookup(host, { all } as never, (err, address) => resolve({ err, address }));
    });

  it('rejects a hostname that resolves to loopback', async () => {
    const { err } = await lookup('localhost');
    expect(err?.message).toBe('blocked_ip');
    expect(err?.code).toBe('EBLOCKEDIP');
  });

  it('rejects when any returned address is blocked (all: true)', async () => {
    const { err } = await lookup('localhost', true);
    expect(err?.message).toBe('blocked_ip');
  });

  it('guardedFetch blocks literal private IPs and non-http schemes without a lookup', async () => {
    await expect(guardedFetch('http://127.0.0.1:1/')).rejects.toThrow('blocked_ip');
    await expect(guardedFetch('http://[::1]:1/')).rejects.toThrow('blocked_ip');
    await expect(guardedFetch('http://169.254.169.254/latest/meta-data')).rejects.toThrow(
      'blocked_ip',
    );
    await expect(guardedFetch('file:///etc/passwd')).rejects.toThrow('blocked_ip');
  });

  it('guardedFetch never reaches a local server even though the URL is syntactically public-looking', async () => {
    let hit = false;
    const srv = http.createServer((_q, r) => {
      hit = true;
      r.end('internal');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const port = (srv.address() as import('node:net').AddressInfo).port;
    try {
      // `localhost` stands in for an attacker domain whose A record is internal.
      await expect(guardedFetch(`http://localhost:${port}/`)).rejects.toBeDefined();
      expect(hit).toBe(false);
    } finally {
      srv.close();
    }
  });
});
