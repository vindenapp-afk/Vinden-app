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
    ])('blocks %s', (ip) => {
      expect(isBlockedIp(ip)).toBe(true);
    });

    it.each(['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111'])(
      'allows public %s',
      (ip) => {
        expect(isBlockedIp(ip)).toBe(false);
      },
    );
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

    it('rejects a malformed URL', async () => {
      await expect(assertPublicHttpUrl('not a url')).rejects.toThrow('invalid_url');
    });
  });
});
