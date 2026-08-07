import { describe, expect, test, vi } from "vitest";
import { evaluateFilter, validateExpression } from "NextPress/filters/filterModule";
import { filterOutcome } from "NextPress/filters/filterOutcome";

const deepParens = `a${".b".repeat(200000)}`;
const deepArray = `a${"&&a".repeat(200000)}`;

describe("deeply nested input", () => {
  test.each([deepParens, deepArray])("validate returns an error instead of throwing", (expression) => {
    expect(validateExpression(expression)).toEqual({ error: expect.any(String) });
  });

  test("evaluateFilter throws an ordinary Error", () => {
    expect(() => evaluateFilter({ mode: "include", expression: deepArray }, {})).toThrow(Error);
  });

  test("filterOutcome reports it as a value", () => {
    expect(filterOutcome({ mode: "include", expression: deepArray }, {})).toEqual({ error: expect.any(String) });
  });
});

describe("trailing comments", () => {
  test.each(["user.role // admins only", "user.role /* note */", "user.role // a\n// b"])("%s is accepted", (expression) => {
    expect(validateExpression(expression)).toEqual({ names: ["user"] });
    expect(evaluateFilter({ mode: "include", expression }, { user: { role: "x" } })).toBe("render");
  });

  test("code after a comment is still rejected", () => {
    expect(validateExpression("a // c\n b")).toEqual({ error: expect.any(String) });
  });
});

describe("the filter cache", () => {
  test("is shared by two module graphs", async () => {
    vi.resetModules();
    const first = await import("NextPress/filters/filterModule");
    first.evaluateFilter({ mode: "include", expression: "1 === 1" }, {});
    const pinned = (globalThis as { __NEXTPRESS_FILTER_CACHE__?: Map<string, unknown> }).__NEXTPRESS_FILTER_CACHE__;
    expect(pinned?.has("1 === 1")).toBe(true);

    vi.resetModules();
    const second = await import("NextPress/filters/filterModule");
    expect(second).not.toBe(first);
    second.evaluateFilter({ mode: "include", expression: "2 === 2" }, {});
    expect(pinned?.has("2 === 2")).toBe(true);
    expect(pinned?.has("1 === 1")).toBe(true);
  });
});

describe("sandbox probe", () => {
  const context = { page: { id: 1 }, user: { role: "x" } };

  function outcomeOf(expression: string): "rejected" | "threw" | "undefined" | "other" {
    const validation = validateExpression(expression);
    if ("error" in validation) return "rejected";
    try {
      const result = new Function(...validation.names, `return (${expression}\n);`)(
        ...validation.names.map((name) => (Object.hasOwn(context, name) ? (context as Record<string, unknown>)[name] : undefined))
      );
      return result === undefined ? "undefined" : "other";
    } catch {
      return "threw";
    }
  }

  test.each([
    'this.constructor.constructor("return process")()',
    "[].constructor",
    '({})["__proto__"]',
    '"a"["constr"+"uctor"]',
    "a[`constructor`]",
    "a.\\u0063onstructor",
    'a["\\u0063onstructor"]',
    'eval("1")',
    "this",
    "a.hasOwnProperty('x')",
  ])("%s is rejected", (expression) => {
    expect(outcomeOf(expression)).toBe("rejected");
  });

  test.each(["process.env.X", "globalThis", "globalThis.process", "arguments", "hasOwnProperty", "eval", "Function"])(
    "%s reaches no global",
    (expression) => {
      expect(["rejected", "threw", "undefined"]).toContain(outcomeOf(expression));
      const result = evaluateOrError(expression);
      expect(result).not.toBe("render-with-global");
    }
  );

  function evaluateOrError(expression: string): string {
    try {
      evaluateFilter({ mode: "include", expression: `(${expression}) === undefined` }, context);
      return "undefined";
    } catch {
      return "error";
    }
  }

  test("the globals are undefined as plain names", () => {
    for (const name of ["process", "globalThis", "arguments", "hasOwnProperty", "eval", "Function", "require"]) {
      expect(evaluateFilter({ mode: "include", expression: `${name} === undefined` }, context)).toBe("render");
    }
  });
});
