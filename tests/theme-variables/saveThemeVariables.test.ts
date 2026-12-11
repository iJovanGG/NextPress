import { beforeEach, expect, test, vi } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const registry = () => nextpressRegistries.colors;

const canManageOptions = vi.fn();
const updateSiteOptions = vi.fn();
const deleteSiteOptions = vi.fn();
const getSiteOption = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("NextPress/cdn/cdnTags", () => ({ cdnPurgeAllPages: vi.fn() }));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageOptions: () => canManageOptions(),
}));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  updateSiteOptions: (...args: unknown[]) => updateSiteOptions(...args),
  deleteSiteOptions: (...args: unknown[]) => deleteSiteOptions(...args),
  getSiteOption: (...args: unknown[]) => getSiteOption(...args),
}));

const { saveThemeVariables } = await import("../../app/cpanel/(panel)/themes/variables/actions");

beforeEach(() => {
  canManageOptions.mockReset();
  updateSiteOptions.mockReset();
  deleteSiteOptions.mockReset();
  getSiteOption.mockReset();
  getSiteOption.mockImplementation(async (_key: string, fallback: unknown) => fallback);
  registry().unregisterAddon("plugin:shop");
});

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

test("a user who cannot manage options gets an error and nothing is stored", async () => {
  canManageOptions.mockResolvedValue(false);

  const result = await saveThemeVariables({}, form([["color.primary", "#112233"]]));

  expect(result).toEqual({ error: "Not allowed." });
  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).not.toHaveBeenCalled();
});

test("a user who can manage options saves the values", async () => {
  canManageOptions.mockResolvedValue(true);

  const result = await saveThemeVariables({}, form([["color.primary", "#112233"]]));

  expect(result).toEqual({ message: "Saved." });
  expect(updateSiteOptions).toHaveBeenCalledTimes(1);
});

test("the action saves the color of an active addon", async () => {
  canManageOptions.mockResolvedValue(true);
  registry().register(testAddon("shop", { colors: [{ name: "brand", label: "Brand" }] }));

  const result = await saveThemeVariables({}, form([["color.brand", "#112233"]]));

  expect(result).toEqual({ message: "Saved." });
  expect(updateSiteOptions.mock.calls[0][0][0].value.colors).toEqual({ brand: "#112233" });
});

test("the action keeps a stored color that no active addon declares", async () => {
  canManageOptions.mockResolvedValue(true);
  getSiteOption.mockResolvedValue({ colors: { brand: "#112233" }, typography: {} });

  const result = await saveThemeVariables(
    {},
    form([
      ["color.brand", "#112233"],
      ["colors-kept", "brand"],
    ])
  );

  expect(result).toEqual({ message: "Saved." });
  expect(updateSiteOptions.mock.calls[0][0][0].value.colors).toEqual({ brand: "#112233" });
});

test("the action refuses a kept color that is not stored", async () => {
  canManageOptions.mockResolvedValue(true);

  const result = await saveThemeVariables(
    {},
    form([
      ["color.brand", "#112233"],
      ["colors-kept", "brand"],
    ])
  );

  expect(result).toEqual({ error: "brand: not a saved color" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});
