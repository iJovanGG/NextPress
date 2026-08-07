// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { readFormValue } from "NextPress/components/input-controls/formValues";
import type { RepeaterControlConfig } from "NextPress/components/input-controls/types";

// The control registry imports every control eagerly, including the file
// picker and gallery, which import the media server actions -- mocked so this
// test does not need a database.
vi.mock("NextPress/media/actions", () => ({
  fetchMedia: vi.fn(),
  requestUpload: vi.fn(),
  pickManyMedia: vi.fn(),
  pickMedia: vi.fn(),
}));

const { default: RepeaterControl } = await import(
  "NextPress/components/input-controls/components/RepeaterControl"
);

const FIELDS: RepeaterControlConfig["fields"] = [
  { key: "heading", type: "text", label: "Heading" },
  { key: "count", type: "number", label: "Count", default: 1 },
];

function setup(
  overrides: Partial<RepeaterControlConfig> = {}
) {
  const onChange = vi.fn();
  const view = render(
    <form>
      <RepeaterControl
        type="repeater"
        name="slides"
        fields={FIELDS}
        value={overrides.value}
        onChange={onChange}
        {...overrides}
      />
    </form>
  );
  return { onChange, form: view.container.querySelector("form")! };
}

afterEach(cleanup);

// The mouse sensor starts after 5px, then the drop goes wherever the pointer
// stops; each title row reports its rect from data-rect-left, 64px apart, as
// a column of fixed-size blocks read horizontally for the mock's sake. Prior
// art: tests/input-controls/GalleryControl.test.tsx's drag() helper.
//
// dnd-kit swallows the ghost click that trails a real mouseup for 50ms (a
// document-level listener removed by a timeout), so a click right after a
// drag must await this before firing.
async function drag(handle: Element, x: number) {
  fireEvent.mouseDown(handle, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.mouseMove(document, { clientX: 10, clientY: 0 });
  fireEvent.mouseMove(document, { clientX: x, clientY: 0 });
  fireEvent.mouseUp(document, { clientX: x, clientY: 0 });
  await new Promise((resolve) => setTimeout(resolve, 60));
}

// A real browser pairs a mousedown/mouseup with no intervening drag into a
// click; jsdom does not synthesize that, so the press helper fires it, the
// same as a user's short click would reach the title's onClick.
function press(handle: Element, x: number) {
  fireEvent.mouseDown(handle, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.mouseUp(document, { clientX: x, clientY: 0 });
  fireEvent.click(handle);
}

test("an empty list shows only the New item button", () => {
  setup();

  expect(screen.getByRole("button", { name: "New item" })).toBeDefined();
  expect(screen.queryByRole("button", { name: /^Item \d/ })).toBeNull();
});

test("items get titles from the position, using the default prefix", () => {
  setup({ value: [{ heading: "a" }, { heading: "b" }] });

  expect(screen.getByRole("button", { name: "Item 1" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Item 2" })).toBeDefined();
});

test("an itemTitle with no placeholder gets the position after it", () => {
  setup({ value: [{ heading: "a" }], itemTitle: "Slide" });

  expect(screen.getByRole("button", { name: "Slide 1" })).toBeDefined();
});

test("an empty or spaces-only itemTitle uses the default title", () => {
  setup({ value: [{ heading: "a" }, { heading: "b" }], itemTitle: "  " });

  expect(screen.getByRole("button", { name: "Item 1" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Item 2" })).toBeDefined();
});

test("an itemTitle placeholder shows the sub-field value, else the position", () => {
  setup({
    value: [{ heading: "Intro", count: 3 }, { count: 5 }],
    itemTitle: "Slide {heading} ({count})",
  });

  expect(screen.getByRole("button", { name: "Slide Intro (3)" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Slide 2 (5)" })).toBeDefined();
});

test("a placeholder for a value that is not text or a number shows the position", () => {
  setup({
    fields: [{ key: "padding", type: "dimensions", label: "Padding" }],
    value: [{ padding: { top: 4, unit: "px" } }],
    itemTitle: "Slide {padding}",
  });

  expect(screen.getByRole("button", { name: "Slide 1" })).toBeDefined();
});

test("a title from a sub-field value moves with its item", async () => {
  setup({ value: [{ heading: "A" }, { heading: "B" }], itemTitle: "{heading}" });

  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const left = Number(this.getAttribute("data-rect-left") ?? "0");
    return { left, top: 0, width: 64, height: 64, x: left, y: 0, right: left + 64, bottom: 64, toJSON: () => ({}) };
  });
  screen.getByRole("button", { name: "A" }).closest("[data-repeater-row]")!.setAttribute("data-rect-left", "0");
  screen.getByRole("button", { name: "B" }).closest("[data-repeater-row]")!.setAttribute("data-rect-left", "64");

  await drag(screen.getByRole("button", { name: "A" }), 100);

  const titles = screen.getAllByRole("button", { expanded: false }).map((button) => button.textContent);
  expect(titles).toEqual(["B", "A"]);
});

test("items are collapsed on mount, a click expands and shows the sub-fields", () => {
  setup({ value: [{ heading: "a" }] });

  expect(screen.queryByLabelText("Heading")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Item 1" }));

  expect(screen.getByLabelText("Heading")).toHaveProperty("value", "a");
});

test("Enter and Space on the focused title toggle it open and closed", () => {
  setup({ value: [{ heading: "a" }] });
  const title = screen.getByRole("button", { name: "Item 1" });

  fireEvent.keyDown(title, { key: "Enter" });
  expect(screen.getByLabelText("Heading")).toBeDefined();

  fireEvent.keyDown(title, { key: " " });
  expect(screen.queryByLabelText("Heading")).toBeNull();
});

test("delete removes the item at once, with no confirmation", () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  fireEvent.click(screen.getByRole("button", { name: "Delete Item 1" }));

  expect(screen.getByRole("button", { name: "Item 1" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Item 2" })).toBeNull();
  expect(onChange).toHaveBeenCalledWith([{ heading: "b" }]);
});

test("deleting the only item sends undefined", () => {
  const { onChange } = setup({ value: [{ heading: "a" }] });

  fireEvent.click(screen.getByRole("button", { name: "Delete Item 1" }));

  expect(onChange).toHaveBeenCalledWith(undefined);
  expect(screen.getByRole("button", { name: "New item" })).toBeDefined();
});

test("New item adds an item at the end, with sub-field defaults, open expanded", () => {
  const { onChange } = setup({ value: [{ heading: "a" }] });

  fireEvent.click(screen.getByRole("button", { name: "New item" }));

  expect(screen.getByRole("button", { name: "Item 2" })).toBeDefined();
  expect(screen.getByLabelText("Count")).toHaveProperty("value", "1");
  expect(onChange).toHaveBeenCalledWith([{ heading: "a" }, { count: 1 }]);
});

test("an expanded sub-field error shows under the sub-field, in place of the description", () => {
  setup({
    value: [{ heading: "toolong" }],
    fields: [{ key: "heading", type: "text", label: "Heading", maxLength: 3, description: "Shown above the slide" }],
  });

  // Collapsed and errored, so its name carries the "has errors" mark too.
  fireEvent.click(screen.getByRole("button", { name: /^(has errors)?Item 1$/ }));

  expect(screen.getByText("Must be at most 3 characters")).toBeDefined();
  expect(screen.queryByText("Shown above the slide")).toBeNull();
});

test("a collapsed item with a sub-field error shows a red mark in its header", () => {
  setup({
    value: [{ heading: "toolong" }, { heading: "ok" }],
    fields: [{ key: "heading", type: "text", label: "Heading", maxLength: 3 }],
  });

  // Matches the pattern in BuilderSettings' collapsed-section error mark: an
  // sr-only "has errors" inside the title button, read as part of its name.
  const item1 = screen.getByRole("button", { name: /^(has errors)?Item 1$/ });
  expect(item1.textContent).toContain("has errors");
  expect(screen.getByRole("button", { name: "Item 2" })).toBeDefined();
});

test("a sub-field shows its label and description", () => {
  setup({
    value: [{ heading: "a" }],
    fields: [{ key: "heading", type: "text", label: "Heading", description: "Shown above the slide" }],
  });

  fireEvent.click(screen.getByRole("button", { name: "Item 1" }));

  expect(screen.getByText("Heading")).toBeDefined();
  expect(screen.getByText("Shown above the slide")).toBeDefined();
});

test("a change in a sub-field sends the full list to the host", () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  fireEvent.click(screen.getByRole("button", { name: "Item 1" }));
  fireEvent.change(screen.getByLabelText("Heading"), { target: { value: "edited" } });

  expect(onChange).toHaveBeenCalledWith([{ heading: "edited" }, { heading: "b" }]);
});

test("a short press on the title toggles open and closed, without reordering", () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  press(screen.getByRole("button", { name: "Item 1" }), 2);

  expect(screen.getByLabelText("Heading")).toHaveProperty("value", "a");
  expect(onChange).not.toHaveBeenCalled();
});

test("dragging a title past the 5px threshold moves the item and does not toggle it", async () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const left = Number(this.getAttribute("data-rect-left") ?? "0");
    return { left, top: 0, width: 64, height: 64, x: left, y: 0, right: left + 64, bottom: 64, toJSON: () => ({}) };
  });

  const item1 = screen.getByRole("button", { name: "Item 1" });
  const item2 = screen.getByRole("button", { name: "Item 2" });
  item1.closest("[data-repeater-row]")!.setAttribute("data-rect-left", "0");
  item2.closest("[data-repeater-row]")!.setAttribute("data-rect-left", "64");

  await drag(item1, 100);

  expect(screen.getByRole("button", { name: "Item 1" })).toHaveProperty("textContent", "Item 1");
  expect(onChange).toHaveBeenCalledWith([{ heading: "b" }, { heading: "a" }]);
  // No toggle: dragging the title must not also expand it.
  expect(screen.queryByLabelText("Heading")).toBeNull();

  vi.restoreAllMocks();
});

test("an expanded item stays expanded, at its new position, after a drag", async () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const left = Number(this.getAttribute("data-rect-left") ?? "0");
    return { left, top: 0, width: 64, height: 64, x: left, y: 0, right: left + 64, bottom: 64, toJSON: () => ({}) };
  });

  fireEvent.click(screen.getByRole("button", { name: "Item 1" }));
  expect(screen.getByLabelText("Heading")).toHaveProperty("value", "a");

  const item1 = screen.getByRole("button", { name: "Item 1" });
  const item2 = screen.getByRole("button", { name: "Item 2" });
  item1.closest("[data-repeater-row]")!.setAttribute("data-rect-left", "0");
  item2.closest("[data-repeater-row]")!.setAttribute("data-rect-left", "64");

  await drag(item1, 100);

  expect(onChange).toHaveBeenCalledWith([{ heading: "b" }, { heading: "a" }]);
  // "a" moved to position 2 and must still be the expanded one.
  expect(screen.getByLabelText("Heading")).toHaveProperty("value", "a");
  expect(screen.getByRole("button", { name: "Item 2" })).toHaveProperty("ariaExpanded", "true");

  vi.restoreAllMocks();
});

test("the title shows a grab cursor", () => {
  setup({ value: [{ heading: "a" }] });

  expect(screen.getByRole("button", { name: "Item 1" }).className).toContain("cursor-grab");
});

test("duplicate inserts a deep copy directly after the original, open and expanded, renumbering titles", () => {
  const { onChange } = setup({ value: [{ heading: "a" }, { heading: "b" }] });

  fireEvent.click(screen.getByRole("button", { name: "Duplicate Item 1" }));

  expect(screen.getByRole("button", { name: "Item 1" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Item 2" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Item 3" })).toBeDefined();
  expect(onChange).toHaveBeenCalledWith([{ heading: "a" }, { heading: "a" }, { heading: "b" }]);

  // The duplicate (now "Item 2") opens expanded; editing it must not mutate
  // the original it was copied from.
  fireEvent.change(screen.getByLabelText("Heading"), { target: { value: "edited" } });
  expect(onChange).toHaveBeenLastCalledWith([
    { heading: "a" },
    { heading: "edited" },
    { heading: "b" },
  ]);
});

test("at maxItems, New item and every duplicate button are disabled, but delete is not", () => {
  setup({
    value: [{ heading: "a" }, { heading: "b" }],
    maxItems: 2,
  });

  expect(screen.getByRole("button", { name: "New item" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Duplicate Item 1" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Duplicate Item 2" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Delete Item 1" })).toHaveProperty("disabled", false);
});

test("the posted hidden JSON value is read back with the form value reader", () => {
  const value = [{ heading: "a", count: 2 }, {}];
  const { form } = setup({ value });

  expect(
    readFormValue({ type: "repeater", name: "slides", fields: FIELDS }, new FormData(form))
  ).toEqual(value);
});
