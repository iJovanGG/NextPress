import { beforeEach, expect, test, vi } from "vitest";
import type { ControlDeclaration } from "NextPress/components/input-controls/types";

const updateSiteOptions = vi.fn();
const deleteSiteOptions = vi.fn();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  updateSiteOptions: (...args: unknown[]) => updateSiteOptions(...args),
  deleteSiteOptions: (...args: unknown[]) => deleteSiteOptions(...args),
}));

const { saveOptionFields } = await import("NextPress/site-options/saveOptionFields");

beforeEach(() => {
  updateSiteOptions.mockReset();
  deleteSiteOptions.mockReset();
});

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

const FIELDS: (ControlDeclaration & { label?: string })[] = [
  { type: "text", name: "site.name", label: "Site name", maxLength: 5 },
  { type: "number", name: "site.count" },
  { type: "boolean", name: "site.flag" },
];

test("writes the declared fields with typed values", async () => {
  const result = await saveOptionFields(
    FIELDS,
    form([
      ["site.name", "Hi"],
      ["site.count", "3"],
      ["site.flag", "true"],
    ])
  );

  expect(result).toEqual({ message: "Saved." });
  expect(updateSiteOptions).toHaveBeenCalledWith([
    { key: "site.name", value: "Hi" },
    { key: "site.count", value: 3 },
    { key: "site.flag", value: true },
  ]);
});

test("an undeclared name is not written", async () => {
  await saveOptionFields(FIELDS, form([["site.name", "Hi"], ["sneaky", "x"]]));

  const written = updateSiteOptions.mock.calls[0][0] as { key: string }[];
  expect(written.map((pair) => pair.key)).not.toContain("sneaky");
});

test("an invalid value returns an error and writes nothing", async () => {
  const result = await saveOptionFields(FIELDS, form([["site.name", "far too long"]]));

  expect(result.error).toMatch(/^Site name: /);
  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).not.toHaveBeenCalled();
});

test("a disabled field is not written", async () => {
  await saveOptionFields(
    [{ type: "text", name: "site.locked", disabled: true }],
    form([["site.locked", "changed"]])
  );

  expect(updateSiteOptions).toHaveBeenCalledWith([]);
  expect(deleteSiteOptions).toHaveBeenCalledWith([]);
});

test("an empty value deletes the record", async () => {
  await saveOptionFields(FIELDS, form([["site.name", "Hi"], ["site.count", ""]]));

  expect(deleteSiteOptions).toHaveBeenCalledWith(["site.count", "site.flag"]);
});

test("a failed write reports an error", async () => {
  updateSiteOptions.mockRejectedValueOnce(new Error("down"));
  vi.spyOn(console, "error").mockImplementation(() => {});

  const result = await saveOptionFields(FIELDS, form([["site.name", "Hi"]]));

  expect(result).toEqual({ error: "Could not save." });
});
