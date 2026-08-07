// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderFilterModal from "NextPress/page-builder/components/BuilderFilterModal";
import type { FilterContext } from "NextPress/filters/filterContext";

afterEach(cleanup);

const CONTEXT: FilterContext = {
  page: {
    id: 7,
    title: "Home",
    slug: "home",
    authorId: "u1",
    pageType: "page",
    status: "published",
    createdAt: "2026-01-01T00:00:00.000Z",
    options: {},
  },
  user: { userId: "u2", role: "editor", caps: ["edit"] },
};

function open(props: Partial<React.ComponentProps<typeof BuilderFilterModal>> = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(<BuilderFilterModal context={CONTEXT} onApply={onApply} onClose={onClose} {...props} />);
  return { onApply, onClose };
}

const input = () => screen.getByLabelText("Filter expression");
const mode = () => screen.getByLabelText("Filter mode") as HTMLSelectElement;
const ok = () => screen.getByRole("button", { name: "OK" }) as HTMLButtonElement;

test("a new filter starts on include", () => {
  open();

  expect(mode().value).toBe("include");
});

test("an existing filter opens with its saved mode and expression", () => {
  open({ filter: { mode: "omit", expression: "user" } });

  expect(mode().value).toBe("omit");
  expect((input() as HTMLInputElement).value).toBe("user");
});

test("OK stores the mode and the expression", () => {
  const { onApply, onClose } = open();

  fireEvent.change(mode(), { target: { value: "omit" } });
  fireEvent.change(input(), { target: { value: "user.role === 'editor'" } });
  fireEvent.click(ok());

  expect(onApply).toHaveBeenCalledWith({ mode: "omit", expression: "user.role === 'editor'" });
  expect(onClose).toHaveBeenCalled();
});

test("a validation error shows under the input and disables OK", () => {
  open();

  fireEvent.change(input(), { target: { value: "a + b" } });

  expect(screen.getByRole("alert").textContent).not.toBe("");
  expect(ok().disabled).toBe(true);
});

test("a valid expression leaves OK enabled with no error", () => {
  open();

  fireEvent.change(input(), { target: { value: "user?.role == 'editor'" } });

  expect(screen.queryByRole("alert")).toBeNull();
  expect(ok().disabled).toBe(false);
});

test("Cancel closes with no change", () => {
  const { onApply, onClose } = open({ filter: { mode: "include", expression: "user" } });

  fireEvent.change(input(), { target: { value: "false" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

test("an empty expression on OK removes the filter", () => {
  const { onApply } = open({ filter: { mode: "include", expression: "user" } });

  fireEvent.change(input(), { target: { value: "  " } });
  fireEvent.click(ok());

  expect(onApply).toHaveBeenCalledWith(undefined);
});

test("Remove filter removes the filter", () => {
  const { onApply, onClose } = open({ filter: { mode: "include", expression: "user" } });

  fireEvent.click(screen.getByRole("button", { name: "Remove filter" }));

  expect(onApply).toHaveBeenCalledWith(undefined);
  expect(onClose).toHaveBeenCalled();
});

test("the filter context shows as JSON with 2-space indentation", () => {
  open();

  const json = screen.getByLabelText("Filter context");

  expect(json.textContent).toBe(JSON.stringify(CONTEXT, null, 2));
});
