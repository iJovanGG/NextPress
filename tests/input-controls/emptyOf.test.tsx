// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TextControl from "../../nextpress/components/input-controls/components/TextControl";
import NumberControl from "../../nextpress/components/input-controls/components/NumberControl";
import SelectControl from "../../nextpress/components/input-controls/components/SelectControl";
import { emptiedValue, emptyOf, jsonFieldValue } from "../../nextpress/components/input-controls/emptyOf";

afterEach(cleanup);

test("each control type has the empty value its factory had", () => {
  expect(emptyOf({ type: "text" })).toBe("");
  expect(emptyOf({ type: "select" })).toBe("");
  expect(emptyOf({ type: "select", multiple: true })).toEqual([]);
  expect(emptyOf({ type: "toggles" })).toEqual([]);
  expect(emptyOf({ type: "boolean" })).toBe(false);
  expect(emptyOf({ type: "number" })).toBeNull();
});

test("a control with no default stores nothing when it is emptied", () => {
  expect(emptiedValue({ type: "text" }, undefined)).toBeUndefined();
  expect(emptiedValue({ type: "text" }, "Hello")).toBe("");
});

test("an emptied text field with a default stores an empty string", () => {
  const onChange = vi.fn();
  render(<TextControl type="text" name="title" value="abc" default="Title" onChange={onChange} />);

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });

  expect(onChange).toHaveBeenLastCalledWith("");
});

test("an emptied select with a default stores an empty string", () => {
  const onChange = vi.fn();
  const options = [{ value: "a", label: "A" }];
  render(<SelectControl type="select" name="pick" value="a" default="a" options={options} onChange={onChange} />);

  fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });

  expect(onChange).toHaveBeenLastCalledWith("");
});

test("an emptied number with a default stores null", () => {
  const onChange = vi.fn();
  render(<NumberControl type="number" name="start" value={5} default={0} onChange={onChange} />);

  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "" } });

  expect(onChange).toHaveBeenLastCalledWith(null);
});

test("a composite value posts as empty text when it is the empty value of its type", () => {
  expect(jsonFieldValue({ type: "gradient" }, undefined)).toBe("");
  expect(jsonFieldValue({ type: "gradient" }, null)).toBe("");
  expect(jsonFieldValue({ type: "gallery" }, [])).toBe("");
  expect(jsonFieldValue({ type: "gallery" }, [{ id: 1 }])).toBe('[{"id":1}]');
  expect(jsonFieldValue({ type: "boxshadow" }, { x: 2 })).toBe('{"x":2}');
});
