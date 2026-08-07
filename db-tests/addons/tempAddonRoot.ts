import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { vi } from "vitest";
import type { AddonType } from "NextPress/addons/types";

// The addon root is cwd-based and read at import, so cwd points at a temp tree.
// Call this before the first import of an addon module.
export function createTempAddonRoot(prefix: string) {
  const workDir = mkdtempSync(path.join(os.tmpdir(), `nextpress-${prefix}-`));
  vi.spyOn(process, "cwd").mockReturnValue(workDir);

  const addonFolder = (type: AddonType, name: string) =>
    path.join(workDir, "nextpress", `${type}s`, name);

  return {
    workDir,
    addonFolder,
    // Returns the folder.
    writeManifest(type: AddonType, name: string, manifest: Record<string, unknown> = {}): string {
      const dir = addonFolder(type, name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ name, type, ...manifest }));
      return dir;
    },
    // Every addon folder, before each test.
    clear: () => rmSync(path.join(workDir, "nextpress"), { recursive: true, force: true }),
    remove: () => rmSync(workDir, { recursive: true, force: true }),
  };
}
