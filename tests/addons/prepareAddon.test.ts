import { expect, test, vi } from "vitest";
import { prepareAddon } from "NextPress/addons/prepareAddon";
import type { DiskAddon } from "NextPress/addons/types";
import type { AddonManifest } from "NextPress/addons/manifest";

const disk = (manifest: Omit<AddonManifest, "name">): DiskAddon => ({
  type: "plugin",
  dir: process.cwd(),
  manifest: { name: "blog", ...manifest },
});

test("the key carries the type", () => {
  expect(prepareAddon(disk({})).addon.key).toBe("plugin:blog");
});

test("a bare element reference is the addon's own; a full one stays", () => {
  const { addon } = prepareAddon(
    disk({
      pageElements: [
        {
          name: "gallery",
          childrenType: ["Image", "core:container", "*"],
          childrenExclude: "gallery",
          initialChild: "image",
        },
      ],
    })
  );

  expect(addon.manifest.pageElements?.[0]).toMatchObject({
    childrenType: ["blog:image", "core:container", "*"],
    childrenExclude: "blog:gallery",
    initialChild: "blog:image",
  });
});

test("an element without children rules gains none", () => {
  const { addon } = prepareAddon(disk({ pageElements: [{ name: "plain" }] }));
  expect(addon.manifest.pageElements?.[0]).toEqual({ name: "plain" });
});

test("a plugin's theme keys are dropped with a warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { addon, problems } = prepareAddon(
    disk({ header: { clientRenderFile: "Header.mjs" }, screenshot: "shot.png" } as Omit<AddonManifest, "name">)
  );

  expect(problems).toEqual([]);
  expect(addon.manifest).not.toHaveProperty("header");
  expect(addon.manifest).not.toHaveProperty("screenshot");
  expect(warn.mock.calls.map(([message]) => message)).toEqual([
    '[nextpress] plugin "blog": "header" is for themes only -- dropped',
    '[nextpress] plugin "blog": "screenshot" is for themes only -- dropped',
  ]);
  warn.mockRestore();
});

test("a plugin's layout defaults are dropped", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const { addon } = prepareAddon(disk({ layoutDefaults: [{ pageType: "post", content: "a.json" }] }));

  expect(addon.manifest).not.toHaveProperty("layoutDefaults");
  warn.mockRestore();
});

test("a plugin's archive layout defaults are dropped", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const { addon } = prepareAddon(disk({ archiveLayoutDefaults: [{ taxonomy: "category", content: "a.json" }] }));

  expect(addon.manifest).not.toHaveProperty("archiveLayoutDefaults");
  warn.mockRestore();
});

test("a plugin's special page defaults are dropped", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const { addon } = prepareAddon(disk({ specialPageDefaults: [{ specialPage: "login", content: "a.json" }] }));

  expect(addon.manifest).not.toHaveProperty("specialPageDefaults");
  warn.mockRestore();
});

test("a theme keeps its theme keys", () => {
  const { addon } = prepareAddon({
    type: "theme",
    dir: process.cwd(),
    manifest: { name: "dark", header: { clientRenderFile: "Header.mjs" } },
  });

  expect(addon.key).toBe("theme:dark");
  expect(addon.manifest.header).toEqual({ clientRenderFile: "Header.mjs" });
});
