import { beforeEach, expect, test, vi } from "vitest";

const updateSiteOptions = vi.fn();
const deleteSiteOptions = vi.fn();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  updateSiteOptions: (...args: unknown[]) => updateSiteOptions(...args),
  deleteSiteOptions: (...args: unknown[]) => deleteSiteOptions(...args),
}));

const { readThemeVariables, storeThemeVariables, themeVariablesCss, canvasVariablesCss } = await import(
  "NextPress/theme-variables/themeVariables"
);

beforeEach(() => {
  updateSiteOptions.mockReset();
  deleteSiteOptions.mockReset();
});

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

// What the form posts for a save of the saved values.
async function save(entries: [string, string][]) {
  const read = readThemeVariables(form(entries));
  if ("error" in read) return read;
  await storeThemeVariables(read.value);
  return read;
}

test("a color and a typography value give the JSON, the :root string and the h1 rules", async () => {
  await save([
    ["color.primary", "#112233"],
    ["color.card-dark", "rgba(0, 0, 0, 0.5)"],
    ["typography.h1", JSON.stringify({ fontSize: 32, fontSizeUnit: "px", color: "#ff0000", fontWeight: "700" })],
    ["typography-dark.h1", "#00ff00"],
  ]);

  expect(updateSiteOptions).toHaveBeenCalledWith([
    {
      key: "theme.variables",
      value: {
        colors: { primary: "#112233", "card-dark": "rgba(0, 0, 0, 0.5)" },
        typography: {
          h1: { fontSize: 32, fontSizeUnit: "px", color: "#ff0000", fontWeight: "700", colorDark: "#00ff00" },
        },
      },
    },
    {
      key: "theme.variablesCss",
      value:
        ":root{--color-card-dark:rgba(0, 0, 0, 0.5);--color-primary:#112233}" +
        "@layer base{h1{font-size:32px;font-weight:700;color:#ff0000}h1:is(.dark,.dark *){color:#00ff00}" +
        "@media (prefers-color-scheme:dark){h1:is(:not(.light,.light *)){color:#00ff00}}}",
    },
  ]);
});

test("a cleared color and a cleared typography property are in neither option", async () => {
  await save([
    ["color.primary", ""],
    ["color.accent", "#abcdef"],
    ["typography.p", JSON.stringify({ fontFamily: "", color: "#111111" })],
  ]);

  const [json, css] = updateSiteOptions.mock.calls[0][0];
  expect(json.value).toEqual({ colors: { accent: "#abcdef" }, typography: { p: { color: "#111111" } } });
  expect(css.value).toBe(":root{--color-accent:#abcdef}@layer base{p{color:#111111}}");
});

test("an element with no value left is not in the JSON", async () => {
  await save([
    ["color.accent", "#abcdef"],
    ["typography.h2", JSON.stringify({})],
    ["typography-dark.h2", ""],
  ]);

  expect(updateSiteOptions.mock.calls[0][0][0].value.typography).toEqual({});
});

test("no values delete both options", async () => {
  await save([["color.primary", ""]]);

  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).toHaveBeenCalledWith(["theme.variables", "theme.variablesCss"]);
});

test("a site color can point at another variable", async () => {
  await save([["color.primary", "var(--color-accent)"]]);

  const [json, css] = updateSiteOptions.mock.calls[0][0];
  expect(json.value.colors).toEqual({ primary: "var(--color-accent)" });
  expect(css.value).toBe(":root{--color-primary:var(--color-accent)}");
});

test("an unsafe color gives an error that names the field and saves nothing", async () => {
  const result = await save([["color.primary", "red;} body{display:none"]]);

  expect(result).toEqual({ error: "Primary: not a valid color" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
  expect(deleteSiteOptions).not.toHaveBeenCalled();
});

test("an unsafe dark color gives an error", async () => {
  const result = await save([["typography-dark.h1", "red}"]]);

  expect(result).toEqual({ error: "Heading 1, dark color: not a valid color" });
});

test("a typography value that fails its check gives an error and saves nothing", async () => {
  const result = await save([["typography.h1", JSON.stringify({ fontWeight: "9999" })]]);

  expect(result).toEqual({ error: "Heading 1: fontWeight is not valid" });
  expect(updateSiteOptions).not.toHaveBeenCalled();
});

test("a line clamp value is not saved", async () => {
  await save([["typography.p", JSON.stringify({ lineClamp: 3, color: "#111111" })]]);

  expect(updateSiteOptions.mock.calls[0][0][0].value.typography.p).toEqual({ color: "#111111" });
});

test("an a-hover value gives an a:hover rule, with the dark color for both dark selectors", () => {
  const css = themeVariablesCss({ colors: {}, typography: { "a-hover": { color: "#123456", colorDark: "#654321" } } });

  expect(css).toBe(
    "@layer base{a:hover{color:#123456}a:hover:is(.dark,.dark *){color:#654321}" +
      "@media (prefers-color-scheme:dark){a:hover:is(:not(.light,.light *)){color:#654321}}}"
  );
});

test("the body value styles the content, and a size takes its unit", () => {
  const css = themeVariablesCss({ colors: {}, typography: { body: { fontSize: 16, fontSizeUnit: "px" } } });

  expect(css).toBe("@layer base{.np-main-content{font-size:16px}}");
});

test("the canvas form sets the variables on the scope root", () => {
  const css = canvasVariablesCss(":root{--color-primary:#112233}");

  expect(css).toContain(":scope{--color-primary:#112233}");
  expect(css).not.toContain(":root");
  expect(canvasVariablesCss("")).toBe("");
});
