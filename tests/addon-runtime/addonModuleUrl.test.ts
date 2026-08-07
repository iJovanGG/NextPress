import { afterEach, describe, expect, test, vi } from "vitest";
import { mkdirSync, writeFileSync, utimesSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { addonModuleUrl, forgetAddonFileTimes } from "NextPress/addon-runtime/addonModuleUrl";

const DIR = path.join(tmpdir(), "nextpress-module-url");
mkdirSync(DIR, { recursive: true });

function write(name: string, body: string): string {
  const file = path.join(DIR, name);
  writeFileSync(file, body);
  return file;
}

describe("addonModuleUrl", () => {
  // Node keys its module cache on the whole URL and never invalidates, so a
  // recompiled plugin would serve its old build until the process restarted.
  test("a changed file yields a different URL", () => {
    const file = write("b.mjs", "export default 1");
    const before = addonModuleUrl(file);

    writeFileSync(file, "export default 2");
    utimesSync(file, new Date(), new Date(Date.now() + 1000));

    expect(addonModuleUrl(file)).not.toBe(before);
  });

  test("an untouched file yields the same URL, so the import is reused", () => {
    const file = write("c.mjs", "export default 1");
    expect(addonModuleUrl(file)).toBe(addonModuleUrl(file));
  });

  // Reporting a missing build is the importer's job -- it has the plugin name
  // and the manifest field to name in the warning.
  test("a missing file still yields an importable href", () => {
    const url = addonModuleUrl(path.join(DIR, "gone.mjs"));
    expect(url.startsWith("file://")).toBe(true);
    expect(url).not.toContain("?v=");
  });
});

describe("addonModuleUrl in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    forgetAddonFileTimes();
  });

  function touch(file: string): void {
    writeFileSync(file, "export default 2");
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
  }

  test("the disk is read once, so a changed file keeps its URL until the addon registers again", () => {
    vi.stubEnv("NODE_ENV", "production");
    const file = write("d.mjs", "export default 1");
    const before = addonModuleUrl(file);

    touch(file);

    expect(addonModuleUrl(file)).toBe(before);
  });

  test("after the times are forgotten, a file an install replaced gets a new URL", () => {
    vi.stubEnv("NODE_ENV", "production");
    const file = write("e.mjs", "export default 1");
    const before = addonModuleUrl(file);

    touch(file);
    forgetAddonFileTimes();

    expect(addonModuleUrl(file)).not.toBe(before);
  });
});
