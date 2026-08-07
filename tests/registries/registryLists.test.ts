import { expect, test } from "vitest";
import {
  nextpressRegistries,
  pluginRegistries,
  themeRegistries,
} from "NextPress/registries/nextpressRegistries";

test("only a theme writes to the theme registry", () => {
  expect(pluginRegistries()).not.toContain(nextpressRegistries.theme);
  expect(themeRegistries()).toContain(nextpressRegistries.theme);
});

test("a theme writes to everything a plugin does", () => {
  expect(themeRegistries()).toEqual(expect.arrayContaining(pluginRegistries()));
});

test("core-only registries are in neither list", () => {
  for (const registry of [nextpressRegistries.routes, nextpressRegistries.cron, nextpressRegistries.targetTypes]) {
    expect(themeRegistries()).not.toContain(registry);
  }
});
