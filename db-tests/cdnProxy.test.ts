import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { closeTestDb, testDb, truncateAll } from "./client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("./client")).testDb,
}));

const { proxy, config } = await import("../proxy");
const { routeCdnTags } = await import("NextPress/db/schema/routeCdnTags");

const HEADER = "Cloudflare-CDN-Cache-Control";

beforeEach(async () => {
  await truncateAll();
  process.env.CDN_CACHE = "1";
  delete process.env.CDN_CACHE_HOURS;
});

afterAll(closeTestDb);

async function headerFor(url: string, cookie?: string): Promise<string | null> {
  const request = new NextRequest(`http://localhost:3000${url}`, {
    headers: cookie ? { cookie } : {},
  });
  const response = await proxy(request);
  return response.headers.get(HEADER);
}

function seedRow(urlPath: string, tags: string[] = ["pageType:page"]) {
  return testDb.insert(routeCdnTags).values({ urlPath, tags });
}

async function cacheTagsFor(url: string): Promise<string[] | null> {
  const request = new NextRequest(`http://localhost:3000${url}`);
  const header = (await proxy(request)).headers.get("Cache-Tag");
  return header === null ? null : header.split(",");
}

test("a path with a row gets the CDN header", async () => {
  await seedRow("/blog");

  expect(await headerFor("/blog")).toBe("max-age=86400");
});

test("CDN_CACHE_HOURS sets the cache time, and a bad value falls back to 24 hours", async () => {
  await seedRow("/blog");

  process.env.CDN_CACHE_HOURS = "2";
  expect(await headerFor("/blog")).toBe("max-age=7200");

  process.env.CDN_CACHE_HOURS = "soon";
  expect(await headerFor("/blog")).toBe("max-age=86400");
});

test("a path without a row gets no header", async () => {
  await seedRow("/blog");

  expect(await headerFor("/about")).toBeNull();
});

test("a query string uses the row of the base path", async () => {
  await seedRow("/blog");

  expect(await headerFor("/blog?page=2")).toBe("max-age=86400");
});

test("the home path uses the row of /", async () => {
  await seedRow("/");

  expect(await headerFor("/")).toBe("max-age=86400");
});

test("a session cookie, with or without the secure prefix, gets no header", async () => {
  await seedRow("/blog");

  expect(await headerFor("/blog", "better-auth.session_token=abc")).toBeNull();
  expect(await headerFor("/blog", "__Secure-better-auth.session_token=abc")).toBeNull();
});

test("the header is off unless CDN_CACHE is 1", async () => {
  await seedRow("/blog");
  process.env.CDN_CACHE = "0";

  expect(await headerFor("/blog")).toBeNull();
});

test("the cpanel still redirects to the login without a session", async () => {
  const request = new NextRequest("http://localhost:3000/cpanel/pages");
  const response = await proxy(request);

  expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fcpanel%2Fpages");
});

test("the cpanel passes with a session and gets no CDN header", async () => {
  await seedRow("/cpanel/pages");

  expect(await headerFor("/cpanel/pages", "better-auth.session_token=abc")).toBeNull();
});

test("a cached page is tagged with page, a path tag for each level and its stored tags", async () => {
  await seedRow("/blog/news", ["pageType:post", "layout:blog"]);

  expect(await cacheTagsFor("/blog/news?page=2")).toEqual([
    "page",
    "path:/blog",
    "path:/blog/news",
    "pageType:post",
    "layout:blog",
  ]);
});

test("the home page gets homepage and no path tag", async () => {
  await seedRow("/");

  expect(await cacheTagsFor("/")).toEqual(["page", "homepage", "pageType:page"]);
});

test("a tag value with a space or a non-ASCII character is URL-encoded", async () => {
  await seedRow("/caf%C3%A9", ["menu:main menu", "term:über"]);

  expect(await cacheTagsFor("/caf%C3%A9")).toEqual([
    "page",
    "path:/caf%C3%A9",
    "menu:main%20menu",
    "term:%C3%BCber",
  ]);
});

test("a response without the cache header gets no Cache-Tag header", async () => {
  await seedRow("/blog");

  expect(await cacheTagsFor("/about")).toBeNull();
  process.env.CDN_CACHE = "0";
  expect(await cacheTagsFor("/blog")).toBeNull();
});

// Next encodes the request headers that a proxy sets on the response, so the test reads them there.
function requestHeadersFor(response: Awaited<ReturnType<typeof proxy>>) {
  const names = (response.headers.get("x-middleware-override-headers") ?? "").split(",");
  return { names, tagged: response.headers.get("x-middleware-request-x-nextpress-cdn-tagged") };
}

async function requestTaggedFlag(url: string, visitorHeader?: string) {
  const request = new NextRequest(`http://localhost:3000${url}`, {
    headers: visitorHeader === undefined ? {} : { "x-nextpress-cdn-tagged": visitorHeader },
  });
  return requestHeadersFor(await proxy(request));
}

test("a path with stored tags passes the tagged flag to the render", async () => {
  await seedRow("/blog");

  expect((await requestTaggedFlag("/blog")).tagged).toBe("1");
});

test("a path without stored tags passes no flag, and a flag from the visitor is removed", async () => {
  await seedRow("/blog");

  const flag = await requestTaggedFlag("/about", "1");

  expect(flag.tagged).toBeNull();
  expect(flag.names).not.toContain("x-nextpress-cdn-tagged");
});

test("a visitor cannot set the flag when the CDN is off or the visitor is signed in", async () => {
  await seedRow("/blog");
  process.env.CDN_CACHE = "0";
  expect(await requestTaggedFlag("/blog", "1")).toMatchObject({ tagged: null });

  process.env.CDN_CACHE = "1";
  const signedIn = new NextRequest("http://localhost:3000/blog", {
    headers: { cookie: "better-auth.session_token=abc", "x-nextpress-cdn-tagged": "1" },
  });
  expect(requestHeadersFor(await proxy(signedIn)).tagged).toBeNull();
});

test("the matcher skips private paths and files and keeps public paths", () => {
  const publicMatcher = new RegExp(`^${config.matcher[1]}$`);
  const matched = (path: string) => publicMatcher.test(path);

  for (const path of ["/", "/blog", "/blog/news", "/login", "/api-docs", "/actions-list"]) {
    expect(matched(path), path).toBe(true);
  }
  for (const path of ["/cpanel/pages", "/actions/12", "/api/auth", "/_next/static/a", "/nextpress/x", "/plugin/a/b", "/logo.png"]) {
    expect(matched(path), path).toBe(false);
  }
});

// Last: it closes the pool.
test("a database failure gives no header", async () => {
  await seedRow("/blog");
  await closeTestDb();

  expect(await headerFor("/blog")).toBeNull();
});
