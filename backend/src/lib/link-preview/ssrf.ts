import dnsCallback, { promises as dns } from 'node:dns';
import net from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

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
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast + reserved
  return false;
}

/** Expands any valid IPv6 text form (compressed, dotted tail) to 8 16-bit groups. */
function parseIPv6(ip: string): number[] | null {
  let text = ip.toLowerCase().split('%')[0]; // drop zone id
  const dotted = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const v4 = dotted[2].split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !(n >= 0 && n <= 255))) return null;
    text = `${dotted[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return nums.length === 8 && nums.every((n) => !Number.isNaN(n)) ? nums : null;
}

function embeddedV4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

function isBlockedIPv6(ip: string): boolean {
  const g = parseIPv6(ip);
  if (!g) return true; // unparseable → refuse
  const high5 = g.slice(0, 5).every((n) => n === 0);
  if (g.slice(0, 7).every((n) => n === 0) && g[7] <= 1) return true; // :: and ::1
  // IPv4-mapped (::ffff:a.b.c.d, also its ::ffff:7f00:1 hex form) — validate embedded v4.
  if (high5 && g[5] === 0xffff) return isBlockedIPv4(embeddedV4(g[6], g[7]));
  // Deprecated IPv4-compatible (::a.b.c.d) and IPv4-translated (::ffff:0:a.b.c.d).
  if (g.slice(0, 6).every((n) => n === 0)) return true;
  if (g.slice(0, 4).every((n) => n === 0) && g[4] === 0xffff && g[5] === 0) return true;
  // NAT64 well-known prefix 64:ff9b::/96 — validate the embedded v4.
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) {
    return isBlockedIPv4(embeddedV4(g[6], g[7]));
  }
  if (g[0] === 0x2002) return isBlockedIPv4(embeddedV4(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique-local fc00::/7
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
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
  // WHATWG URL keeps the brackets on IPv6 literals; strip them so the literal
  // is checked directly instead of being sent to DNS.
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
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

/**
 * Connect-time `lookup` for the guarded fetch agent. `assertPublicHttpUrl`
 * validates the hostname *before* the request, but a plain `fetch` resolves the
 * name a second time — an attacker-controlled DNS server can answer the check
 * with a public address and the connection with 169.254.169.254 (DNS rebinding).
 * Validating inside the socket's own lookup means the address that is checked is
 * the address that is connected to.
 */
export function safeLookup(
  hostname: string,
  options: dnsCallback.LookupOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | dnsCallback.LookupAddress[],
    family?: number,
  ) => void,
): void {
  dnsCallback.lookup(hostname, options, (err, address, family) => {
    if (err) return callback(err, address as string, family);
    const list = Array.isArray(address) ? address : [{ address, family: family ?? 0 }];
    if (list.length === 0 || list.some((a) => isBlockedIp(a.address))) {
      const blocked = new Error('blocked_ip') as NodeJS.ErrnoException;
      blocked.code = 'EBLOCKEDIP';
      return callback(blocked, '', 0);
    }
    return callback(null, address, family);
  });
}

const guardedAgent = new Agent({ connect: { lookup: safeLookup } });

/**
 * `fetch` whose every outbound connection is re-validated: literal IPs and
 * schemes up front, hostnames at connect time. Pair with `assertPublicHttpUrl`
 * for early, descriptive errors; this closes the resolve-then-connect gap.
 */
export function guardedFetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
  // Literal-IP hosts never reach the DNS lookup, so check them here as well.
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^\[(.*)\]$/, '$1');
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    (net.isIP(host) && isBlockedIp(host))
  ) {
    return Promise.reject(new Error('blocked_ip'));
  }
  return undiciFetch(url, {
    ...(init as Record<string, unknown>),
    dispatcher: guardedAgent,
  }) as unknown as Promise<Response>;
}
