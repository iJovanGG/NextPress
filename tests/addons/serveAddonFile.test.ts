import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { serveAddonFile } from "NextPress/addons/serveAddonFile";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const URL_PATH = "/plugin/cached/Box.mjs";
const addon = testAddon("cached");
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-serve-"));
  const diskPath = path.join(dir, "Box.mjs");
  writeFileSync(diskPath, "export default 1;");
  nextpressRegistries.files.register({ ...addon, files: [{ url: URL_PATH, diskPath }] });
});

afterAll(() => {
  nextpressRegistries.files.unregisterAddon(addon.key);
  rmSync(dir, { recursive: true, force: true });
});

afterEach(() => vi.unstubAllEnvs());

async function cacheControl(query: string): Promise<string | null> {
  const response = await serveAddonFile(new Request(`http://localhost${URL_PATH}${query}`), URL_PATH);
  expect(response.status).toBe(200);
  return response.headers.get("Cache-Control");
}

test("in production, a versioned URL is cached for a year and never revalidated", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(await cacheControl("?v=abc")).toBe("public, max-age=31536000, immutable");
});

test("in production, a URL without a version is revalidated on each view", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(await cacheControl("")).toBe("public, max-age=0, must-revalidate");
});

test("outside production, a versioned URL is revalidated, since a file changes while the server runs", async () => {
  vi.stubEnv("NODE_ENV", "development");
  expect(await cacheControl("?v=abc")).toBe("public, max-age=0, must-revalidate");
});

async function served(headers: Record<string, string>): Promise<Response> {
  return serveAddonFile(new Request(`http://localhost${URL_PATH}`, { headers }), URL_PATH);
}

test("a revalidation of an unchanged file gets 304 with no body", async () => {
  const lastModified = (await served({})).headers.get("Last-Modified")!;
  const response = await served({ "If-Modified-Since": lastModified });

  expect(response.status).toBe(304);
  expect(await response.text()).toBe("");
  expect(response.headers.get("Last-Modified")).toBe(lastModified);
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
});

test("a revalidation after the file changed gets the new file", async () => {
  const response = await served({ "If-Modified-Since": new Date(0).toUTCString() });

  expect(response.status).toBe(200);
  expect(await response.text()).toBe("export default 1;");
});

test("a date that cannot be read gets the whole file", async () => {
  expect((await served({ "If-Modified-Since": "not a date" })).status).toBe(200);
});
