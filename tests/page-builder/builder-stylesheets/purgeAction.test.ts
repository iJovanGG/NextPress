import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const guard = vi.hoisted(() => ({ allowed: true }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageOptions: async () => guard.allowed }));

const { purgeBuilderStylesheetCache } = await import("../../../app/cpanel/(panel)/options/page-builder/actions");

let root: string;
const cacheDir = () => path.join(root, "temp", "builder-stylesheets");

function writeCacheFiles(...names: string[]) {
  mkdirSync(cacheDir(), { recursive: true });
  for (const name of names) writeFileSync(path.join(cacheDir(), name), ".a { color: red }");
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "nextpress-purge-"));
  vi.spyOn(process, "cwd").mockReturnValue(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  guard.allowed = true;
  rmSync(root, { recursive: true, force: true });
});

test("the purge deletes every file in the cache folder and returns the count", async () => {
  writeCacheFiles(`${"a".repeat(32)}.css`, `${"b".repeat(32)}.css`, "left-over.tmp");

  expect(await purgeBuilderStylesheetCache()).toEqual({ deleted: 3 });
  expect(readdirSync(cacheDir())).toEqual([]);
});

test("a missing cache folder gives a count of 0", async () => {
  expect(await purgeBuilderStylesheetCache()).toEqual({ deleted: 0 });
});

test("the purge refuses a caller who cannot manage options and deletes nothing", async () => {
  writeCacheFiles(`${"a".repeat(32)}.css`);
  guard.allowed = false;

  expect(await purgeBuilderStylesheetCache()).toEqual({ error: "Not allowed." });
  expect(readdirSync(cacheDir())).toEqual([`${"a".repeat(32)}.css`]);
});
