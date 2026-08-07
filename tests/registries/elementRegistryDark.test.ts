import { afterEach, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

afterEach(() => {
  nextpressRegistries.elements.unregisterAddon("widgets");
  vi.restoreAllMocks();
});

test.each([
  ["select", { options: [{ value: "a", label: "A" }] }],
  ["number", {}],
  ["length", {}],
  ["color", {}],
])("a %s style field may support dark mode", (type, extra) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const addon = testAddon("widgets", {
    pageElements: [
      {
        name: "slider",
        styleSettings: [{ key: "tone", type, cssVariable: "--w-tone", supportsDarkmode: true, ...extra }],
      },
    ],
  } as never);

  nextpressRegistries.elements.register(addon);

  expect(nextpressRegistries.elements.get("widgets:slider")?.styleSettings?.[0]).toMatchObject({
    key: "tone",
    supportsDarkmode: true,
  });
  expect(warn).not.toHaveBeenCalled();
});
