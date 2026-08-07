// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderChrome from "NextPress/page-builder/components/BuilderChrome";

afterEach(cleanup);

test("the chrome shows the add button only when it gets onAddContainer", () => {
  render(<BuilderChrome label="Heading" onRemove={() => {}} />);

  expect(screen.queryByRole("button", { name: "Add a container inside" })).toBeNull();
});

test("the add button calls onAddContainer and does not select the element", () => {
  const onAddContainer = vi.fn();
  const onSelect = vi.fn();
  render(
    <div onClick={onSelect}>
      <BuilderChrome label="Container" onAddContainer={onAddContainer} />
    </div>
  );

  fireEvent.click(screen.getByRole("button", { name: "Add a container inside" }));

  expect(onAddContainer).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});

test("the funnel button sits between Duplicate and Remove", () => {
  render(<BuilderChrome label="Heading" onDuplicate={() => {}} onFilter={() => {}} onRemove={() => {}} />);

  const names = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));

  expect(names).toEqual(["Duplicate Heading", "Filter Heading", "Remove Heading"]);
});

test("the funnel button calls onFilter and does not select the element", () => {
  const onFilter = vi.fn();
  const onSelect = vi.fn();
  render(
    <div onClick={onSelect}>
      <BuilderChrome label="Heading" onFilter={onFilter} />
    </div>
  );

  fireEvent.click(screen.getByRole("button", { name: "Filter Heading" }));

  expect(onFilter).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});

test("the funnel button is marked only when the element has a filter", () => {
  const { rerender } = render(<BuilderChrome label="Heading" onFilter={() => {}} />);
  expect(screen.getByRole("button", { name: "Filter Heading" }).hasAttribute("data-filtered")).toBe(false);

  rerender(<BuilderChrome label="Heading" onFilter={() => {}} filter={{ mode: "omit", expression: "!user" }} />);
  expect(screen.getByRole("button", { name: "Filter Heading" }).hasAttribute("data-filtered")).toBe(true);
});
