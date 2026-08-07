import { afterEach, beforeEach, expect, test, vi } from "vitest";

let requestHeaders: Record<string, string> = {};

vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestHeaders),
}));

const { hashedClientIp } = await import("NextPress/rate-limit/hashedClientIp");

async function hashFor(headersOfRequest: Record<string, string>): Promise<string> {
  requestHeaders = headersOfRequest;
  return hashedClientIp();
}

beforeEach(() => {
  vi.stubEnv("CLIENT_IP_HEADER", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("the hash is a hex string that does not hold the IP, and one IP gives one hash", async () => {
  const first = await hashFor({ "cf-connecting-ip": "203.0.113.7" });
  const second = await hashFor({ "cf-connecting-ip": "203.0.113.7" });
  const other = await hashFor({ "cf-connecting-ip": "203.0.113.8" });

  expect(first).toMatch(/^[0-9a-f]{64}$/);
  expect(first).not.toContain("203");
  expect(second).toBe(first);
  expect(other).not.toBe(first);
});

test("by default the Cloudflare header wins over x-forwarded-for", async () => {
  const cloudflare = await hashFor({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" });

  expect(cloudflare).toBe(await hashFor({ "cf-connecting-ip": "203.0.113.7" }));
});

test("by default x-forwarded-for gives its rightmost entry, which the nearest proxy wrote", async () => {
  const forwarded = await hashFor({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 198.51.100.1" });

  expect(forwarded).toBe(await hashFor({ "cf-connecting-ip": "198.51.100.1" }));
});

test("with CLIENT_IP_HEADER=x-forwarded-for the Cloudflare header is ignored", async () => {
  vi.stubEnv("CLIENT_IP_HEADER", "x-forwarded-for");

  const forwarded = await hashFor({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "9.9.9.9, 198.51.100.1" });

  vi.stubEnv("CLIENT_IP_HEADER", undefined);
  expect(forwarded).toBe(await hashFor({ "cf-connecting-ip": "198.51.100.1" }));
});

test("with another header name the full value of that header is the IP", async () => {
  vi.stubEnv("CLIENT_IP_HEADER", "x-real-ip");

  const real = await hashFor({ "x-real-ip": "198.51.100.1", "x-forwarded-for": "9.9.9.9", "cf-connecting-ip": "8.8.8.8" });

  vi.stubEnv("CLIENT_IP_HEADER", undefined);
  expect(real).toBe(await hashFor({ "cf-connecting-ip": "198.51.100.1" }));
});

test("a named header that the request lacks gives the shared no-IP hash, whatever other headers say", async () => {
  vi.stubEnv("CLIENT_IP_HEADER", "x-real-ip");

  const missing = await hashFor({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" });

  expect(missing).toBe(await hashFor({}));
});

test("IPv6 addresses in one /64 give the same hash, and other /64 prefixes give another hash", async () => {
  const first = await hashFor({ "cf-connecting-ip": "2001:db8:1:2::1" });
  const sameNetwork = await hashFor({ "cf-connecting-ip": "2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd" });
  const otherNetwork = await hashFor({ "cf-connecting-ip": "2001:db8:1:3::1" });

  expect(sameNetwork).toBe(first);
  expect(otherNetwork).not.toBe(first);
});

test("an IPv4-mapped IPv6 address gives the hash of the IPv4 address", async () => {
  const mapped = await hashFor({ "cf-connecting-ip": "::ffff:198.51.100.1" });

  expect(mapped).toBe(await hashFor({ "cf-connecting-ip": "198.51.100.1" }));
});

test("a request without an IP header still gives one shared hash", async () => {
  const none = await hashFor({});
  const empty = await hashFor({ "x-forwarded-for": "  " });

  expect(none).toMatch(/^[0-9a-f]{64}$/);
  expect(empty).toBe(none);
});
