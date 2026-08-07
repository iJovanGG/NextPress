import { describe, expect, test } from "vitest";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";

// Plugin mutations check for conflicts, await (migrations, role persistence),
// then act on that verdict. Two addons running that sequence at once can both
// pass a check that only one should, so the operations must not interleave --
// whatever plugin names they carry.
describe("plugin mutations do not interleave across addons", () => {
  test("a check-then-act sequence is not observed by another addon", async () => {
    const claimed = new Set<string>();
    const rejected: string[] = [];

    // Mirrors activatePlugin: look, await, then claim what the look allowed.
    async function claim(plugin: string, key: string) {
      if (claimed.has(key)) {
        rejected.push(plugin);
        return;
      }
      await Promise.resolve();
      claimed.add(key);
    }

    await Promise.all([
      withAddonLock(() => claim("alpha", "shop")),
      withAddonLock(() => claim("beta", "shop")),
    ]);

    // Exactly one may take the key; the loser must have seen it taken.
    expect(claimed.size).toBe(1);
    expect(rejected).toEqual(["beta"]);
  });
});
