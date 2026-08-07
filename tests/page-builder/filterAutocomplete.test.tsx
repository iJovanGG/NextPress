// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderFilterModal from "NextPress/page-builder/components/BuilderFilterModal";
import type { FilterContext } from "NextPress/filters/filterContext";

afterEach(cleanup);

const PAGE: FilterContext["page"] = {
  id: 7,
  title: "Home",
  slug: "home",
  authorId: "u1",
  pageType: "page",
  status: "published",
  createdAt: "2026-01-01T00:00:00.000Z",
  options: { "core:noIndex": true },
};

const SIGNED_IN: FilterContext = { page: PAGE, user: { userId: "u2", role: "editor", caps: ["edit"] } };
const ANONYMOUS: FilterContext = { page: PAGE };

function open(context: FilterContext = SIGNED_IN) {
  const onClose = vi.fn();
  render(<BuilderFilterModal context={context} onApply={vi.fn()} onClose={onClose} />);
  return { onClose };
}

const input = () => screen.getByLabelText("Filter expression") as HTMLInputElement;
const ok = () => screen.getByRole("button", { name: "OK" }) as HTMLButtonElement;
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(input(), { key });
const options = () => within(screen.queryByRole("listbox") ?? document.createElement("div")).queryAllByRole("option").map((item) => item.textContent ?? "");
const result = () => screen.queryByLabelText("Filter result")?.textContent ?? "";

test("a dot lists the keys at that path with their value type", () => {
  open();

  type("page.");

  expect(options()).toContain("slugstring");
  expect(options()).toContain("optionsobject");
  expect(options()).toContain("idnumber");
});

test("the letters after the dot filter the list", () => {
  open();

  type("page.sl");

  expect(options()).toEqual(["slugstring"]);
});

test("the top level lists the context keys by their first letters", () => {
  open();

  type("pa");

  expect(options()).toEqual(["pageobject"]);
});

test("the user keys show when the user is absent", () => {
  open(ANONYMOUS);

  type("user?.");

  expect(options()).toEqual(["userIdstring", "rolestring", "capsarray"]);
});

test("a key under an absent parent is inserted after ?.", () => {
  open(ANONYMOUS);

  type("user.ro");
  press("Enter");

  expect(input().value).toBe("user?.role");
});

test("a key that is not an identifier is inserted in bracket form", () => {
  open();

  type("page.options.");
  press("Enter");

  expect(input().value).toBe('page.options["core:noIndex"]');
});

test("Tab inserts the highlighted key and closes the list", () => {
  open();

  type("page.sl");
  press("Tab");

  expect(input().value).toBe("page.slug");
  expect(options()).toEqual([]);
});

test("the arrow keys move the highlight", () => {
  open();

  type("user.");
  press("ArrowDown");
  press("Enter");
  expect(input().value).toBe("user.role");

  type("user.");
  press("ArrowDown");
  press("ArrowUp");
  press("Enter");
  expect(input().value).toBe("user.userId");
});

test("Esc closes the list and not the modal, and a second Esc closes the modal", () => {
  const { onClose } = open();

  type("page.");
  press("Escape");

  expect(options()).toEqual([]);
  expect(onClose).not.toHaveBeenCalled();

  press("Escape");
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("methods and values are not suggested", () => {
  open();

  type("page.slug.");

  expect(options()).toEqual([]);
});

test("a name that is not in the context shows a warning and OK stays enabled", () => {
  open();

  type("usr.role");

  expect(screen.getByText(/usr.*is not in the current context/)).toBeTruthy();
  expect(ok().disabled).toBe(false);
});

test("a name in the context shows no warning, also user when signed out", () => {
  open(ANONYMOUS);

  type("user?.role === 'editor' && page.title");

  expect(screen.queryByText(/is not in the current context/)).toBeNull();
});

test("the preview says the element renders", () => {
  open();

  type("user");

  expect(result()).toMatch(/renders/i);
});

test("the preview says the element is omitted", () => {
  open(ANONYMOUS);

  type("user");

  expect(result()).toMatch(/omitted/i);
});

test("the preview says the expression throws", () => {
  open(ANONYMOUS);

  type("user.role");

  expect(result()).toMatch(/throws/i);
});

test("the preview follows the mode", () => {
  open();

  type("user");
  fireEvent.change(screen.getByLabelText("Filter mode"), { target: { value: "omit" } });

  expect(result()).toMatch(/omitted/i);
});

test("there is no preview for an empty or invalid expression", () => {
  open();
  expect(screen.queryByLabelText("Filter result")).toBeNull();

  type("user ||");
  expect(screen.queryByLabelText("Filter result")).toBeNull();
});

test("page lists templateName and specialType as strings when the context lacks them", () => {
  open();

  type("page.");

  expect(options()).toContain("templateNamestring");
  expect(options()).toContain("specialTypestring");
});

test("page lists templateName and specialType once when the context has them", () => {
  open({ page: { ...PAGE, templateName: "page", specialType: "404" } });

  type("page.");

  expect(options().filter((item) => item === "templateNamestring")).toHaveLength(1);
  expect(options().filter((item) => item === "specialTypestring")).toHaveLength(1);
});

test("the letters after the dot filter the always-listed page keys", () => {
  open(ANONYMOUS);

  type("page.spec");

  expect(options()).toEqual(["specialTypestring"]);
});
