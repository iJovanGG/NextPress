import { describe, expect, test } from "vitest";
import { readFormValue } from "NextPress/components/input-controls/formValues";
import type { ControlDeclaration } from "NextPress/components/input-controls/types";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

function read(field: ControlDeclaration, entries: [string, string][]) {
  return readFormValue(field, form(entries));
}

describe("text", () => {
  const field: ControlDeclaration = { type: "text", name: "t" };

  test("reads the posted string", () => {
    expect(read(field, [["t", "hello"]])).toBe("hello");
  });

  test("keeps an emptied field as the empty string", () => {
    expect(read(field, [["t", ""]])).toBe("");
  });

  test("reads nothing when the name was not posted", () => {
    expect(read(field, [["other", "x"]])).toBeUndefined();
  });
});

describe("number", () => {
  const field: ControlDeclaration = { type: "number", name: "n" };

  test("reads a number", () => {
    expect(read(field, [["n", "12.5"]])).toBe(12.5);
  });

  test("an empty entry is no value", () => {
    expect(read(field, [["n", ""]])).toBeUndefined();
  });

  test("a non-numeric entry is kept as posted, for the validator", () => {
    expect(read(field, [["n", "abc"]])).toBe("abc");
  });
});

describe("select", () => {
  test("reads one value", () => {
    expect(
      read({ type: "select", name: "s", options: [] }, [["s", "a"]])
    ).toBe("a");
  });

  test("the empty choice is no value", () => {
    expect(
      read({ type: "select", name: "s", options: [] }, [["s", ""]])
    ).toBeUndefined();
  });

  test("a multiple select reads every entry", () => {
    expect(
      read({ type: "select", name: "s", options: [], multiple: true }, [
        ["s", "a"],
        ["s", "b"],
      ])
    ).toEqual(["a", "b"]);
  });
});

describe("composite controls post JSON", () => {
  test("boolean", () => {
    expect(read({ type: "boolean", name: "b" }, [["b", "true"]])).toBe(true);
  });

  test("dimensions", () => {
    expect(
      read({ type: "dimensions", name: "d" }, [["d", '{"top":4,"unit":"px"}']])
    ).toEqual({ top: 4, unit: "px" });
  });

  test("length", () => {
    expect(
      read({ type: "length", name: "l" }, [["l", '{"size":4,"unit":"rem"}']])
    ).toEqual({ size: 4, unit: "rem" });
    expect(read({ type: "length", name: "l" }, [["l", '"auto"']])).toBe("auto");
  });

  test("repeater", () => {
    const items = [{ heading: "a" }, {}];
    expect(read({ type: "repeater", name: "r", fields: [] }, [["r", JSON.stringify(items)]])).toEqual(
      items
    );
  });

  test("an empty entry is no value", () => {
    expect(read({ type: "boolean", name: "b" }, [["b", ""]])).toBeUndefined();
  });

  test("a bad JSON entry is no value", () => {
    expect(read({ type: "typography", name: "t" }, [["t", "{oops"]])).toBeUndefined();
  });
});

describe("multiselect and radio", () => {
  test("a multiselect reads its posted JSON", () => {
    const field = { type: "multiselect", name: "m" } as ControlDeclaration;
    const options = [{ value: "1", label: "News" }];

    expect(read(field, [["m", JSON.stringify(options)]])).toEqual(options);
  });

  test("a searchselect reads its posted option value", () => {
    const field = { type: "searchselect", name: "p" } as ControlDeclaration;

    expect(read(field, [["p", "1"]])).toBe("1");
  });

  test("a radio keeps the empty string as a value", () => {
    const field: ControlDeclaration = { type: "radio", name: "r", options: [] };

    expect(read(field, [["r", ""]])).toBe("");
  });
});
