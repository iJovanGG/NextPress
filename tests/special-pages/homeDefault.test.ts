import { afterEach, expect, test } from "vitest";
import { CORE_DIR } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { specialPageDefault } from "NextPress/special-pages/specialPageDefault";

afterEach(() => {
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
});

function registerCoreSpecialPages(): void {
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
}

test("the home page shows the welcome heading and the horizon line while no page holds it", () => {
  registerCoreSpecialPages();

  const home = specialPageDefault("home");

  expect(home?.label).toBe("Home");
  const heading = home?.content[0].children[0].children[0];
  expect(heading).toMatchObject({ elementId: "core:heading", settings: { title: "Nextpress", subheading: "welcome to" } });
  expect(home?.css).toContain("horizon-line");
  expect(home?.css).toContain("horizonCycle");
});

test("the keys of the default are new each time, and its styles follow them", () => {
  registerCoreSpecialPages();
  const first = specialPageDefault("home");
  nextpressRegistries.specialPages.unregisterAddon(CORE_KEY);
  registerCoreSpecialPages();
  const second = specialPageDefault("home");

  expect(second?.content[0].key).not.toBe(first?.content[0].key);
  expect(Object.keys(second?.styleSettings.viewports?.desktop ?? {})).toContain(second?.content[0].key);
});
