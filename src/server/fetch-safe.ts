// Reads a web address on someone's behalf. This runs on a personal computer, where a link must never be able to
// reach another local service, so every byte from outside comes through fetchSafe.
import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import http, { type IncomingHttpHeaders } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { networkInterfaces } from "node:os";
import type { Readable } from "node:stream";
import zlib from "node:zlib";
import { Problem } from "../domain/problem.ts";

const UA = "Mozilla/5.0 (compatible; Flipbook/0.1)";

export interface FetchOptions {
  timeout?: number;
  /** Stop after this many bytes. */
  max?: number;
  /** Lets tests reach a server of their own. */
  allow?: (ip: string) => boolean;
}
export interface Reply {
  url: string;
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  /** The body was longer than `max`. */
  cut: boolean;
  type: string;
}
export type Fetch = (url: string, opts?: FetchOptions) => Promise<Reply>;
const coded = (message: string, code: string) => Object.assign(new Error(message), { code });

/* ---- which addresses are outside ---- */
const v4 = new BlockList(),
  global6 = new BlockList(),
  special6 = new BlockList();
const LOCAL_4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
];
for (const [net, bits] of LOCAL_4) v4.addSubnet(net, bits);
// IPv6 is the other way round: only global unicast is let through, which already shuts out loopback,
// link-local, unique-local, multicast, IPv4-mapped and NAT64. Then the tunnels and documentation ranges inside it.
global6.addSubnet("2000::", 3, "ipv6");
const LOCAL_6: [string, number][] = [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
];
for (const [net, bits] of LOCAL_6) special6.addSubnet(net, bits, "ipv6");

const isPublic = (ip: string) => {
  const fam = isIP(ip);
  if (!fam || !(fam === 4 ? !v4.check(ip) : global6.check(ip, "ipv6") && !special6.check(ip, "ipv6")))
    return false;
  // This computer's own public address leads back to the services listening on it.
  const own = new BlockList();
  for (const a of Object.values(networkInterfaces()).flatMap((l) => l ?? []))
    own.addAddress(a.address.split("%")[0], a.family === "IPv6" ? "ipv6" : "ipv4");
  return !own.check(ip, fam === 6 ? "ipv6" : "ipv4");
};

const refuse = (message: string): never => {
  throw new Problem(message, 400, "EBLOCKED");
};
export const httpUrl = (url: string | URL) => {
  const u = URL.parse(url) ?? refuse("Not a web address.");
  if (u.protocol !== "http:" && u.protocol !== "https:") refuse("Only http and https links can be read.");
  if (u.username || u.password) refuse("Links with a name or password in them are not allowed.");
  return u;
};

/* ---- fetching ---- */
const until = <T>(promise: Promise<T>, signal: AbortSignal) =>
  new Promise<T>((yes, no) => {
    const stop = () => no(signal.reason);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    promise.then(yes, no).finally(() => signal.removeEventListener("abort", stop));
  });

const addressesOf = async (
  u: URL,
  allow: FetchOptions["allow"],
  signal: AbortSignal,
): Promise<LookupAddress[]> => {
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const found = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await until(dnsLookup(host, { all: true }), signal);
  if (!found.length) throw coded("no address", "ENOTFOUND");
  if (!found.every(({ address }) => allow?.(address) || isPublic(address)))
    refuse("That address is on this computer or a private network.");
  return found;
};

const once = (u: URL, found: LookupAddress[], max: number, signal: AbortSignal) =>
  new Promise<Omit<Reply, "url">>((yes, no) => {
    // Hand the socket exactly what was checked, so a second DNS answer cannot redirect the connection.
    const lookup: LookupFunction = (_host, o, cb) =>
      o.all ? cb(null, found) : cb(null, found[0].address, found[0].family);
    const req = (u.protocol === "https:" ? https : http).request(
      u,
      {
        agent: false,
        lookup,
        signal,
        headers: {
          "user-agent": UA,
          accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "accept-encoding": "gzip, br, deflate",
          "accept-language": "en",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0,
          headers = res.headers;
        const done = (body: Buffer, cut: boolean) => {
          yes({
            status,
            headers,
            body,
            cut,
            type: (headers["content-type"] ?? "").split(";")[0].trim().toLowerCase(),
          });
          req.destroy();
        };
        if (status >= 300 && status < 400 && headers.location) return done(Buffer.alloc(0), false);
        const enc = (headers["content-encoding"] ?? "").trim().toLowerCase();
        // Sync flush: a body cut short still yields what did arrive.
        const unzip =
          enc === "br"
            ? zlib.createBrotliDecompress({ finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH })
            : /^(x-)?(gzip|deflate)$/.test(enc)
              ? zlib.createUnzip({ finishFlush: zlib.constants.Z_SYNC_FLUSH })
              : null;
        const stream: Readable = unzip ? res.pipe(unzip) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          if (size + c.length <= max) {
            chunks.push(c);
            size += c.length;
            return;
          }
          chunks.push(c.subarray(0, max - size));
          size = max;
          stream.removeAllListeners("data");
          done(Buffer.concat(chunks), true);
        });
        stream.on("end", () => done(Buffer.concat(chunks), false));
        stream.on("error", no);
        res.on("error", no);
        res.on("aborted", () => no(coded("cut off", "ECONNRESET")));
      },
    );
    req.on("error", no);
    req.end();
  });

export const fetchSafe: Fetch = async (url, opts = {}) => {
  const signal = AbortSignal.timeout(opts.timeout ?? 8000),
    max = opts.max ?? 3 * 1024 * 1024;
  let u = httpUrl(url);
  try {
    for (let hop = 0; hop <= 5; hop++) {
      const res = await once(u, await addressesOf(u, opts.allow, signal), max, signal);
      if (!(res.status >= 300 && res.status < 400 && res.headers.location)) return { ...res, url: u.href };
      u = httpUrl(new URL(res.headers.location, u));
    }
    throw new Error("too many redirects");
  } catch (e) {
    if (signal.aborted) throw coded("timed out", "ETIMEDOUT");
    throw e;
  }
};
