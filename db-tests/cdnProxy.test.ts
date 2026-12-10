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
});

afterAll(closeTestDb);

async function headerFor(url: string, cookie?: string): Promise<string | null> {
  const request = new NextRequest(`http://localhost:3000${url}`, {
    headers: cookie ? { cookie } : {},
  });
  const response = await proxy(request);
  return response.headers.get(HEADER);
}

function seedRow(urlPath: string) {
  return testDb.insert(routeCdnTags).values({ urlPath, tags: ["pageType:page"] });
}

test("a path with a row gets the CDN header", async () => {
  await seedRow("/blog");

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
