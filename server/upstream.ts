import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { Agent, request } from 'undici';
import { AppError } from './errors.ts';

// All outbound HTTP goes through this file. Provider addresses, redirects, artwork links and
// playlist entries are untrusted input, so every connection is checked against private ranges
// (SSRF protection), at DNS-resolution time and again on each redirect.

const never = new BlockList(); // Blocked even when private hosts are allowed.
never.addSubnet('0.0.0.0', 8);
never.addSubnet('169.254.0.0', 16); // Link-local, including cloud metadata services.
never.addSubnet('224.0.0.0', 3); // Multicast and reserved.
never.addAddress('::', 'ipv6');
never.addSubnet('fe80::', 10, 'ipv6');
never.addSubnet('ff00::', 8, 'ipv6');
never.addSubnet('64:ff9b::', 96, 'ipv6'); // NAT64 and 6to4 can embed any IPv4 address.
never.addSubnet('2002::', 16, 'ipv6');

const internal = new BlockList();
for (const [net, bits] of [
  ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15],
] as const) internal.addSubnet(net, bits);
internal.addAddress('::1', 'ipv6');
internal.addSubnet('fc00::', 7, 'ipv6');

export function isBlockedAddress(ip: string, allowPrivate: boolean): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const addr = mapped ?? ip;
  const family = isIP(addr) === 6 ? 'ipv6' : 'ipv4';
  // BlockList also matches IPv4-mapped IPv6 written in hex against the IPv4 rules.
  return never.check(addr, family) || (!allowPrivate && internal.check(addr, family));
}

class BlockedAddress extends Error {
  code = 'EBLOCKED';
}

/** Reserved for the built-in demo. The .invalid ending can never be a real address. */
export const DEMO_HOST = 'demo.invalid';

const MAX_REDIRECTS = 5;
const MAX_JSON_BYTES = 96 * 1024 * 1024;

export interface UpstreamResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Readable;
  /** Address after redirects. Relative playlist entries resolve against this. */
  url: URL;
}

export class Upstream {
  #agent: Agent;
  #allowPrivate: boolean;
  #demo: (() => Promise<string>) | undefined;

  constructor(opts: { allowPrivateHosts: boolean; timeoutMs: number; demo?: () => Promise<string> }) {
    this.#allowPrivate = opts.allowPrivateHosts;
    this.#demo = opts.demo;
    const lookup: LookupFunction = (hostname, options, callback) => {
      dnsLookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
        if (err) return callback(err, '', 0);
        if (addresses.some((a) => isBlockedAddress(a.address, opts.allowPrivateHosts))) {
          return callback(new BlockedAddress('blocked address'), '', 0);
        }
        if (options.all) return callback(null, addresses);
        const first = addresses[0]!;
        callback(null, first.address, first.family);
      });
    };
    this.#agent = new Agent({
      connect: { lookup, timeout: Math.min(opts.timeoutMs, 10_000) },
      headersTimeout: opts.timeoutMs,
      bodyTimeout: 30_000, // Silence between chunks, not total duration.
    });
  }

  #check(url: URL) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedAddress('blocked protocol');
    // Literal addresses skip DNS, so the lookup hook above never sees them.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && isBlockedAddress(host, this.#allowPrivate)) throw new BlockedAddress('blocked address');
  }

  /** Opens a request and follows redirects. The caller must consume or destroy `body`. */
  async open(target: URL, opts: { headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<UpstreamResponse> {
    let url = target;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        this.#check(url);
        // Only this one name leads to the app's own demo server; its replies keep the public name.
        const actual = this.#demo && url.host === DEMO_HOST ? new URL(url.pathname + url.search, await this.#demo()) : url;
        const res = await request(actual, {
          dispatcher: this.#agent,
          signal: opts.signal,
          headers: { 'user-agent': 'iptv-player/0.1', 'accept-encoding': 'identity', ...opts.headers },
        });
        const location = res.headers.location;
        if (res.statusCode >= 300 && res.statusCode < 400 && typeof location === 'string') {
          res.body.on('error', () => {}).destroy();
          url = new URL(location, url);
          continue;
        }
        return { status: res.statusCode, headers: res.headers, body: res.body, url };
      }
    } catch (err) {
      throw toAppError(err);
    }
    throw new AppError(502, 'provider_bad_response', 'The provider redirected too many times.');
  }

  /** Fetches JSON, retrying once when the provider drops the connection or has a server error. */
  async json(url: URL): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await this.open(url, { signal: AbortSignal.timeout(120_000) });
        if (res.status !== 200) {
          res.body.on('error', () => {}).destroy();
          throw statusError(res.status);
        }
        const text = (await readAll(res.body, MAX_JSON_BYTES)).toString('utf8').trim();
        if (text === '') return null;
        try {
          return JSON.parse(text);
        } catch {
          throw new AppError(502, 'provider_bad_response',
            'The provider sent a reply that is not valid playlist data. Check the server address.');
        }
      } catch (err) {
        const e = toAppError(err);
        if (attempt === 0 && e.code === 'provider_unreachable') {
          await sleep(300);
          continue;
        }
        throw e;
      }
    }
  }

  close() {
    return this.#agent.destroy();
  }
}

export async function readAll(body: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      size += (chunk as Buffer).length;
      if (size > maxBytes) throw new AppError(502, 'provider_bad_response', 'The provider sent too much data.');
      chunks.push(chunk as Buffer);
    }
  } catch (err) {
    throw toAppError(err);
  }
  return Buffer.concat(chunks);
}

/** Maps a non-success provider status to a user-facing error. */
export function statusError(status: number): AppError {
  if (status === 401) return new AppError(502, 'provider_auth', 'The provider rejected this login.');
  if (status === 404) return new AppError(404, 'provider_not_found', 'The provider does not have this item right now.');
  if (status >= 500 && status < 600) {
    return new AppError(502, 'provider_unreachable', `The provider had a server error (${status}).`);
  }
  return new AppError(502, 'provider_refused',
    `The provider refused the request (${status}). The subscription may have expired, or its connection limit may be in use.`);
}

/** Never copies the original message: it can contain the provider address. */
function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const code = (err as { code?: string }).code ?? '';
  if (code === 'EBLOCKED') {
    return new AppError(400, 'provider_blocked_address',
      'This address is private or not allowed. To use a provider on your own network, set ALLOW_PRIVATE_HOSTS=true on the server.');
  }
  if (/TIMEOUT|ETIMEDOUT/.test(code) || (err as Error).name === 'TimeoutError') {
    return new AppError(504, 'provider_timeout', 'The provider took too long to respond.');
  }
  return new AppError(502, 'provider_unreachable', 'Could not connect to the provider.');
}
