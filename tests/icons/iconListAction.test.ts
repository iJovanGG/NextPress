import { afterEach, expect, test, vi } from "vitest";

const canCurrentUserUseBuilder = vi.hoisted(() => vi.fn());
vi.mock("NextPress/guards/pageGuards", () => ({ canCurrentUserUseBuilder }));

import { getIconList } from "NextPress/icons/iconListAction";

afterEach(() => {
  canCurrentUserUseBuilder.mockReset();
});

test("it lists the outline and the solid icons by name", async () => {
  canCurrentUserUseBuilder.mockResolvedValue(true);

  const { outline, solid } = await getIconList();

  expect(outline.length).toBeGreaterThan(200);
  expect(solid.length).toBe(outline.length);
  expect(outline.map((icon) => icon.name)).toContain("academic-cap");
  expect(solid.map((icon) => icon.name)).toContain("academic-cap-solid");
  expect(outline.some((icon) => icon.name.endsWith("-solid"))).toBe(false);
  expect(solid.every((icon) => icon.name.endsWith("-solid"))).toBe(true);
});

test("each icon carries its SVG code", async () => {
  canCurrentUserUseBuilder.mockResolvedValue(true);

  const { outline, solid } = await getIconList();

  expect(outline[0].svg).toMatch(/^<svg\b/);
  expect(solid[0].svg).toMatch(/^<svg\b/);
});

test("the names are in alphabetical order", async () => {
  canCurrentUserUseBuilder.mockResolvedValue(true);

  const { outline } = await getIconList();
  const names = outline.map((icon) => icon.name);

  expect(names).toEqual([...names].sort());
});

test("the list does not fill the icon registry", async () => {
  canCurrentUserUseBuilder.mockResolvedValue(true);

  await getIconList();

  expect(globalThis.__NEXTPRESS_ICONS__?.size ?? 0).toBe(0);
});

test("a user who cannot use the builder gets no list", async () => {
  canCurrentUserUseBuilder.mockResolvedValue(false);

  await expect(getIconList()).rejects.toThrow("not authorised");
});
