import { describe, expect, test } from "vitest";
import { evaluateFilter, validateExpression } from "NextPress/filters/filterModule";
import type { FilterContext } from "NextPress/filters/filterContext";

const page = {
  id: 7,
  title: "Home",
  slug: "docs/intro",
  authorId: "a1",
  pageType: "page",
  status: "published" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
  options: { "core:noIndex": true },
};
const signedIn: FilterContext = {
  page,
  user: { userId: "u1", role: "editor", caps: ["edit_pages", "view_cpanel"] },
};
const signedOut: FilterContext = { page };

const include = (expression: string, context = signedIn) =>
  evaluateFilter({ mode: "include", expression }, context);

describe("allowed syntax", () => {
  test.each([
    ["user.role === 'editor'", signedIn, "render"],
    ["user.role === 'editor'", { page, user: { ...signedIn.user!, role: "x" } }, "omit"],
    ["user?.role === 'editor'", signedOut, "omit"],
    ["!user", signedOut, "render"],
    ["user && user.caps.includes('edit_pages')", signedIn, "render"],
    ["user?.caps.indexOf('nope') >= 0", signedIn, "omit"],
    ["page.slug.length > 3", signedIn, "render"],
    ["page.options['core:noIndex']", signedIn, "render"],
    ["page.options?.['core:noIndex']", signedIn, "render"],
    ["['editor', 'admin'].includes(user?.role)", signedIn, "render"],
    ["user?.role ?? 'guest'", signedOut, "render"],
    ["(user ? 1 : 0) == 1", signedIn, "render"],
    ["page.id != 7 || page.title !== 'Home'", signedIn, "omit"],
    ["page.id <= 7 && page.id >= 7 && page.id < 8 && page.id > 6", signedIn, "render"],
    ["`plain` === 'plain'", signedIn, "render"],
    ["null == user?.nothing", signedIn, "render"],
    ["false", signedIn, "omit"],
  ] as const)("%s", (expression, context, expected) => {
    expect(include(expression, context)).toBe(expected);
  });

  test("omit renders on false and omits on true", () => {
    expect(evaluateFilter({ mode: "omit", expression: "!user" }, signedOut)).toBe("omit");
    expect(evaluateFilter({ mode: "omit", expression: "!user" }, signedIn)).toBe("render");
  });

  test("validate lists the names the expression uses", () => {
    expect(validateExpression("user?.role === 'a' && page.id")).toEqual({
      names: expect.arrayContaining(["user", "page"]),
    });
  });
});

describe("rejected syntax", () => {
  test.each([
    "function () {}",
    "() => 1",
    "(() => { while (true) {} })()",
    "new Date()",
    "a = 1",
    "a++",
    "typeof a",
    "'a' in b",
    "a instanceof b",
    "[...a]",
    "(1, 2)",
    "tag`x`",
    "`a${b}`",
    "/x/.test(a)",
    "1 + 2",
    "a.map(b)",
    "a.includes.call(b)",
    "a[b]",
    "a[`x`]",
    "a.constructor",
    "a?.constructor",
    "a['constructor']",
    "a['__proto__']",
    "a.prototype",
    "a['prototype']",
    "a; b",
    "if (a) {}",
    "",
  ])("%s", (expression) => {
    expect(validateExpression(expression)).toEqual({ error: expect.any(String) });
  });
});

describe("security", () => {
  test.each(["process.env.X", "window.x", "globalThis.x"])("%s cannot read a global", (expression) => {
    expect(() => include(expression)).toThrow(TypeError);
  });

  test.each(["process?.env?.X", "window?.x", "globalThis?.x"])("%s gives undefined", (expression) => {
    expect(include(`${expression} === undefined`)).toBe("render");
  });

  test("a plain name constructor is undefined, not Object.prototype.constructor", () => {
    expect(include("constructor === undefined")).toBe("render");
  });

  test("a name that is not in the context is undefined", () => {
    expect(include("nothing === undefined")).toBe("render");
  });

  test("a name does not read the context's prototype chain", () => {
    expect(include("toString === undefined")).toBe("render");
  });
});

describe("errors", () => {
  test("user.role throws for a signed-out context and user?.role does not", () => {
    expect(() => include("user.role", signedOut)).toThrow();
    expect(() => include("user?.role", signedOut)).not.toThrow();
  });

  test("an expression that fails validation throws", () => {
    expect(() => include("a + b")).toThrow();
  });

  test("a changed string is validated again, also after the old one was cached", () => {
    expect(include("page.id === 7")).toBe("render");
    expect(() => include("page.id === 7 + 0")).toThrow();
    expect(include("page.id === 7")).toBe("render");
  });

  test("the cache keeps working after more than 1000 different expressions", () => {
    for (let i = 0; i < 1200; i++) expect(include(`page.id === ${i}`)).toBe(i === 7 ? "render" : "omit");
    expect(include("page.id === 7")).toBe("render");
    expect(() => include("page.id + 1")).toThrow();
  });
});
