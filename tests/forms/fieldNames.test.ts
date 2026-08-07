import { describe, expect, test } from "vitest";
import { nameFromLabel, nameProblem } from "NextPress/forms/shared/fieldNames";

describe("the name from a label", () => {
  test("is lower case with underscores", () => {
    expect(nameFromLabel("Your email", "text")).toBe("your_email");
  });

  test("drops characters that a name does not allow", () => {
    expect(nameFromLabel("Phone number?", "text")).toBe("phone_number");
  });

  test("turns . and - into _", () => {
    expect(nameFromLabel("a.b-c", "text")).toBe("a_b_c");
  });

  test("a result that does not start with a letter falls back to the field type", () => {
    expect(nameFromLabel("1st choice", "text")).toBe("text");
    expect(nameFromLabel("_x", "text")).toBe("text");
  });

  test("falls back to the field type when nothing is left", () => {
    expect(nameFromLabel("", "text")).toBe("text");
    expect(nameFromLabel("???", "text")).toBe("text");
    expect(nameFromLabel("123", "text")).toBe("text");
  });
});

describe("a field name", () => {
  test("may use letters, digits and _", () => {
    expect(nameProblem("first_name2", new Set())).toBeUndefined();
  });

  test("may not use . or -", () => {
    expect(nameProblem("first.name", new Set())).toBeDefined();
    expect(nameProblem("first-name", new Set())).toBeDefined();
  });
});
