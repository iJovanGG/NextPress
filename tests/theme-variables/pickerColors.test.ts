import { afterEach, expect, test, vi } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

const guard = vi.hoisted(() => ({ allowed: true }));
vi.mock("NextPress/guards/pageGuards", () => ({ canCurrentUserUseBuilder: async () => guard.allowed }));

const { getPickerColors } = await import("NextPress/theme-variables/pickerColorsAction");

afterEach(() => {
  nextpressRegistries.colors.unregisterAddon("plugin:shop");
  guard.allowed = true;
});

test("the action gives the flagged core colors and the flagged colors of active addons", async () => {
  nextpressRegistries.colors.register(
    testAddon("shop", {
      colors: [
        { name: "brand", label: "Brand", showInColorPicker: true },
        { name: "brand-soft", label: "Brand, soft" },
      ],
    })
  );

  expect(await getPickerColors()).toEqual([
    { varName: "--color-background", label: "Background" },
    { varName: "--color-background-dark", label: "Background, dark" },
    { varName: "--color-card", label: "Card" },
    { varName: "--color-card-dark", label: "Card, dark" },
    { varName: "--color-border", label: "Border" },
    { varName: "--color-border-dark", label: "Border, dark" },
    { varName: "--color-primary", label: "Primary" },
    { varName: "--color-secondary", label: "Secondary" },
    { varName: "--color-accent", label: "Accent" },
    { varName: "--color-brand", label: "Brand" },
  ]);
});

test("a user who cannot use the builder is refused", async () => {
  guard.allowed = false;

  await expect(getPickerColors()).rejects.toThrow("not authorised");
});
