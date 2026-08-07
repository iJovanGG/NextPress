import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const updateSiteOptions = vi.fn();
const deleteSiteOptions = vi.fn();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  updateSiteOptions: (...args: unknown[]) => updateSiteOptions(...args),
  deleteSiteOptions: (...args: unknown[]) => deleteSiteOptions(...args),
}));

const { readThemeVariables, storeThemeVariables } = await import("NextPress/theme-variables/themeVariables");

const registry = () => nextpressRegistries.colors;

const brand = testAddon("shop", {
  label: "Shop",
  colors: [
    { name: "brand", label: "Brand" },
    { name: "brand-dark", label: "Brand, dark" },
  ],
});

const warn = vi.spyOn(console, "warn");

beforeEach(() => {
  updateSiteOptions.mockReset();
  deleteSiteOptions.mockReset();
  warn.mockReset().mockImplementation(() => {});
});

afterEach(() => {
  registry().unregisterAddon("plugin:shop");
  registry().unregisterAddon("plugin:blog");
});

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

// The stored colors are what the site has saved before this save.
async function save(entries: [string, string][], stored: Record<string, string> = {}) {
  const read = readThemeVariables(form(entries), registry().fields(), stored);
  if ("error" in read) return read;
  await storeThemeVariables(read.value);
  return read;
}

test("the groups list the colors of an addon under its display name", () => {
  registry().register(brand);

  expect(registry().groups()).toEqual([
    {
      owner: "plugin:shop",
      label: "Shop",
      colors: [
        { name: "brand", label: "Brand" },
        { name: "brand-dark", label: "Brand, dark", default: undefined },
      ],
    },
  ]);
});

test("an addon without a label shows its name", () => {
  registry().register(testAddon("blog", { colors: [{ name: "accent-2", label: "Accent 2" }] }));

  expect(registry().groups()[0].label).toBe("blog");
});

test("an addon without colors has no group", () => {
  registry().register(testAddon("blog", {}));

  expect(registry().groups()).toEqual([]);
});

test("a removed addon has no group", () => {
  registry().register(brand);
  registry().unregisterAddon("plugin:shop");

  expect(registry().groups()).toEqual([]);
});

test("the groups come in the order of the owner keys", () => {
  registry().register(testAddon("shop", { colors: [{ name: "brand", label: "Brand" }] }));
  registry().register(testAddon("blog", { colors: [{ name: "tag", label: "Tag" }] }));

  expect(registry().groups().map((group) => group.owner)).toEqual(["plugin:blog", "plugin:shop"]);
});

test("a saved addon color is in the JSON and in the :root string", async () => {
  registry().register(brand);

  await save([["color.brand", "#112233"]]);

  expect(updateSiteOptions).toHaveBeenCalledWith([
    { key: "theme.variables", value: { colors: { brand: "#112233" }, typography: {} } },
    { key: "theme.variablesCss", value: ":root{--color-brand:#112233}" },
  ]);
});

test("a cleared addon color saves nothing", async () => {
  registry().register(brand);

  await save([["color.brand", ""]]);

  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).toHaveBeenCalled();
});

test("an unsafe addon color gives an error that names the field", async () => {
  registry().register(brand);

  const result = await save([["color.brand", "red; } body { display: none"]]);

  expect(result).toEqual({ error: "Brand: not a valid color" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});

test("a posted color that no addon declares is not saved", async () => {
  await save([["color.brand", "#112233"]]);

  expect(updateSiteOptions).not.toHaveBeenCalled();
});

const withColors = (name: string, colors: unknown[]) =>
  testAddon(name, { colors: colors as never });

test.each([
  ["a name with a capital", { name: "Brand", label: "Brand" }, 'color "Brand"'],
  ["a name that starts with a digit", { name: "1brand", label: "Brand" }, 'color "1brand"'],
  ["a name with an underscore", { name: "my_brand", label: "Brand" }, 'color "my_brand"'],
  ["an empty label", { name: "brand", label: "  " }, 'color "brand"'],
  ["a default", { name: "brand", label: "Brand", default: "#ff0000" }, "default is not a color key"],
  ["a showInColorPicker that is not a boolean", { name: "brand", label: "Brand", showInColorPicker: "yes" }, "showInColorPicker must be a boolean"],
  ["a value that is not an object", "brand", "color must be an object"],
  ["no name", { label: "Brand" }, "color without a name"],
])("%s is a conflict", (_case, color, message) => {
  const failures = registry().findConflicts(withColors("shop", [color]));

  expect(failures).toHaveLength(1);
  expect(failures[0]).toContain(message);
});

test("a name that appears twice in one manifest is a conflict", () => {
  const failures = registry().findConflicts(
    withColors("shop", [
      { name: "brand", label: "Brand" },
      { name: "brand", label: "Brand 2" },
    ])
  );

  expect(failures).toEqual(["duplicate color: brand"]);
});

test("colors that is not an array is a conflict", () => {
  const failures = registry().findConflicts(testAddon("shop", { colors: "brand" as never }));

  expect(failures).toEqual(["colors must be an array"]);
});

test("a valid manifest has no conflict", () => {
  expect(registry().findConflicts(brand)).toEqual([]);
  expect(registry().findConflicts(withColors("shop", [{ name: "brand", label: "Brand", showInColorPicker: true }]))).toEqual([]);
});

test("a name that matches a core color is dropped with one warning, and the other colors load", () => {
  registry().register(
    withColors("shop", [
      { name: "primary", label: "Primary" },
      { name: "brand", label: "Brand" },
    ])
  );

  expect(registry().fields().map((field) => field.name)).toEqual(["brand"]);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0][0]).toContain('"primary"');
  expect(warn.mock.calls[0][0]).toContain("plugin:shop");
  expect(warn.mock.calls[0][0]).toContain("core");
});

test("a name that another addon holds is dropped with one warning that names both owners", () => {
  registry().register(withColors("blog", [{ name: "brand", label: "Blog brand" }]));
  registry().register(withColors("shop", [{ name: "brand", label: "Shop brand" }, { name: "tag", label: "Tag" }]));

  expect(registry().groups().map((group) => [group.owner, group.colors.map((color) => color.name)])).toEqual([
    ["plugin:blog", ["brand"]],
    ["plugin:shop", ["tag"]],
  ]);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0][0]).toContain('"brand"');
  expect(warn.mock.calls[0][0]).toContain("plugin:shop");
  expect(warn.mock.calls[0][0]).toContain("plugin:blog");
});

test("the same color is dropped when the registration order changes", () => {
  registry().register(withColors("shop", [{ name: "brand", label: "Shop brand" }]));
  registry().register(withColors("blog", [{ name: "brand", label: "Blog brand" }]));

  expect(registry().groups().map((group) => group.owner)).toEqual(["plugin:blog"]);
  expect(warn).toHaveBeenCalledTimes(1);
});

test("a dropped color returns when the addon that held the name is removed", () => {
  registry().register(withColors("blog", [{ name: "brand", label: "Blog brand" }]));
  registry().register(withColors("shop", [{ name: "brand", label: "Shop brand" }]));
  registry().unregisterAddon("plugin:blog");

  expect(registry().groups().map((group) => group.owner)).toEqual(["plugin:shop"]);
});

test("registering the same addon again does not warn again", () => {
  const shop = withColors("shop", [{ name: "primary", label: "Primary" }]);
  registry().register(shop);
  registry().register(shop);

  expect(warn).toHaveBeenCalledTimes(1);
});

const kept = (name: string, value: string): [string, string][] => [
  [`color.${name}`, value],
  ["colors-kept", name],
];

test("a kept color of an inactive addon stays in the JSON and in the :root string", async () => {
  await save([...kept("brand", "#112233"), ["color.primary", "#445566"]], { brand: "#112233" });

  expect(updateSiteOptions).toHaveBeenCalledWith([
    { key: "theme.variables", value: { colors: { primary: "#445566", brand: "#112233" }, typography: {} } },
    { key: "theme.variablesCss", value: ":root{--color-primary:#445566;--color-brand:#112233}" },
  ]);
});

test("a kept name that is not stored is refused", async () => {
  const result = await save(kept("brand", "#112233"), {});

  expect(result).toEqual({ error: "brand: not a saved color" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});

test("a kept name that breaks the name rule is refused", async () => {
  const result = await save(kept("Bad Name", "#112233"), { "Bad Name": "#112233" });

  expect(result).toEqual({ error: "Bad Name: not a valid color name" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});

test("a bad kept value gives an error that names the field and saves nothing", async () => {
  const result = await save(kept("brand", "red; } body { display: none"), { brand: "#112233" });

  expect(result).toEqual({ error: "brand: not a valid color" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});

test("a kept name that is a core color or an active addon color is read once", async () => {
  registry().register(brand);

  await save([...kept("primary", "#445566"), ...kept("brand", "#112233")], {
    primary: "#445566",
    brand: "#112233",
  });

  expect(updateSiteOptions).toHaveBeenCalledWith([
    { key: "theme.variables", value: { colors: { primary: "#445566", brand: "#112233" }, typography: {} } },
    { key: "theme.variablesCss", value: ":root{--color-primary:#445566;--color-brand:#112233}" },
  ]);
});

test("a kept color with no value is dropped", async () => {
  await save(kept("brand", ""), { brand: "#112233" });

  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).toHaveBeenCalled();
});
