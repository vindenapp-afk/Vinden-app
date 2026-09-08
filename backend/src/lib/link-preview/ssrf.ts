import { promises as dns } from 'node:dns';
import net from 'node:net';

/**
 * SSRF guard for the link-preview fetcher (WS7.3). Rejects any URL whose host
 * resolves to a private, loopback, link-local, or otherwise reserved address —
 * closing the `http://169.254.169.254/` cloud-metadata hole and friends.
 */

export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isBlockedIPv4(ip);
  if (net.isIPv6(ip)) return isBlockedIPv6(ip);
  return true; // not a parseable IP → refuse
}

function isBlockedIPv4(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // private
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local (incl. cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 192 && b === 0) return true; // 192.0.0.0/24 & test nets
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isBlockedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true; // loopback / unspecified
  if (lower.startsWith('fe80')) return true; // link-local
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique-local
  // IPv4-mapped (::ffff:a.b.c.d) — validate the embedded v4.
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedIPv4(mapped[1]);
  if (lower.startsWith('ff')) return true; // multicast
  return false;
}

/**
 * Resolves the host and throws if any resolved address is blocked. Returns the
 * validated URL object. Only http/https are allowed.
 */
export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('invalid_url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('blocked_scheme');
  }
  const host = url.hostname;
  // A literal IP host is checked directly (no DNS).
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw new Error('blocked_ip');
    return url;
  }
  const addrs = await dns.lookup(host, { all: true });
  if (addrs.length === 0) throw new Error('dns_empty');
  for (const a of addrs) {
    if (isBlockedIp(a.address)) throw new Error('blocked_ip');
  }
  return url;
}
