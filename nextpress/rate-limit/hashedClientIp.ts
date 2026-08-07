import { createHmac, randomBytes } from "node:crypto";
import { isIPv6 } from "node:net";
import { headers } from "next/headers";

// On globalThis, like the counts: every module graph must hash one IP to one value.
declare global {
  var __NEXTPRESS_IP_HASH_KEY__: Buffer | undefined;
}

// Random for each process: the counts do not outlive a restart, so the hashes need not either.
function hashKey(): Buffer {
  globalThis.__NEXTPRESS_IP_HASH_KEY__ ??= randomBytes(32);
  return globalThis.__NEXTPRESS_IP_HASH_KEY__;
}

const NO_IP = "unknown";

// shortcut: the default trusts a header that a client can fake when the site has no proxy; set CLIENT_IP_HEADER per setup (see .env.example).
async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  const named = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();

  if (named === "x-forwarded-for") return rightmost(requestHeaders.get("x-forwarded-for"));
  if (named) return (requestHeaders.get(named) ?? "").trim();

  const cloudflare = requestHeaders.get("cf-connecting-ip")?.trim();
  if (cloudflare) return cloudflare;
  return rightmost(requestHeaders.get("x-forwarded-for"));
}

// The nearest proxy writes the last entry, so a client cannot fake it.
function rightmost(forwardedFor: string | null): string {
  return (forwardedFor?.split(",").at(-1) ?? "").trim();
}

const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

// One user often controls a whole /64, so the first 4 groups stand for the user.
function networkOf(ip: string): string {
  const mapped = MAPPED_IPV4.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;

  const [head, tail] = ip.split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const zeros = Array<string>(8 - headGroups.length - tailGroups.length).fill("0");
  const groups = tail === undefined ? headGroups : [...headGroups, ...zeros, ...tailGroups];

  return groups.slice(0, 4).map((group) => group.padStart(4, "0").toLowerCase()).join(":");
}

// A hash for a rate limit key, so the counts hold no IP or email in clear text.
export function hashedText(text: string): string {
  return createHmac("sha256", hashKey()).update(text).digest("hex");
}

// A hash of the client IP, for a rate limit key.
export async function hashedClientIp(): Promise<string> {
  const ip = (await clientIp()) || NO_IP;
  return hashedText(networkOf(ip));
}
