// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderChrome from "NextPress/page-builder/components/BuilderChrome";
import BuilderShell from "NextPress/page-builder/components/BuilderShell";
import ContainerElementBuilder from "NextPress/page-builder/elements/components/ContainerElement.builder";
import { filterOutcome } from "NextPress/filters/filterOutcome";

afterEach(cleanup);

test("the chrome shows the include filter as text", () => {
  render(<BuilderChrome label="Heading" filter={{ mode: "include", expression: "user" }} />);

  expect(screen.getByText("Include if: user")).toBeTruthy();
});

test("the chrome shows the omit filter as text", () => {
  render(<BuilderChrome label="Heading" filter={{ mode: "omit", expression: "!user" }} />);

  expect(screen.getByText("Omit if: !user")).toBeTruthy();
});

test("the filter text has the full text as its tooltip", () => {
  render(<BuilderChrome label="Heading" filter={{ mode: "include", expression: "user" }} />);

  expect(screen.getByText("Include if: user").getAttribute("title")).toBe("Include if: user");
});

test("a throwing filter shows the error in red", () => {
  render(
    <BuilderChrome label="Heading" filter={{ mode: "include", expression: "user.role" }} filterError="user is undefined" />
  );

  const text = screen.getByText(/user is undefined/);

  expect(text.className).toContain("text-error");
  expect(text.getAttribute("title")).toContain("user is undefined");
});

test("the chrome shows no filter text without a filter", () => {
  render(<BuilderChrome label="Heading" />);

  expect(screen.queryByText(/if:/)).toBeNull();
});

test("a wrapped element shows its filter text only while selected", () => {
  const filter = { mode: "omit" as const, expression: "!user" };
  const { rerender } = render(<BuilderShell elementId="h" label="Heading" filter={filter} />);
  expect(screen.queryByText("Omit if: !user")).toBeNull();

  rerender(<BuilderShell elementId="h" label="Heading" selected filter={filter} />);
  expect(screen.getByText("Omit if: !user")).toBeTruthy();
});

test("a structural element shows its filter text only while selected", () => {
  const filter = { mode: "omit" as const, expression: "!user" };
  const { rerender } = render(
    <ContainerElementBuilder elementId="c" onSelect={() => {}} filter={filter} />
  );
  expect(screen.queryByText("Omit if: !user")).toBeNull();

  rerender(<ContainerElementBuilder elementId="c" selected onSelect={() => {}} filter={filter} />);
  expect(screen.getByText("Omit if: !user")).toBeTruthy();
});

const OVERLAY_LABEL = "Omitted for current context";
const overlay = () => screen.getByText(OVERLAY_LABEL).closest("[data-omitted-overlay]");

test("a wrapped element that is omitted shows an overlay that lets clicks through", () => {
  render(
    <BuilderShell elementId="h" label="Heading" omitted>
      <span>Text</span>
    </BuilderShell>
  );

  expect(overlay()?.className).toContain("pointer-events-none");
});

test("an omitted structural element shows the overlay even when not selected", () => {
  render(
    <ContainerElementBuilder elementId="c" omitted onSelect={() => {}}>
      <span>Child</span>
    </ContainerElementBuilder>
  );

  expect(overlay()?.className).toContain("pointer-events-none");
});

test("an element that is not omitted has no overlay", () => {
  render(<BuilderShell elementId="h" label="Heading" />);

  expect(screen.queryByText(OVERLAY_LABEL)).toBeNull();
});

const SIGNED_IN = { page: { title: "Home" }, user: { userId: "u1", role: "editor", caps: [] } };

test("filterOutcome gives render or omit for the context", () => {
  expect(filterOutcome({ mode: "include", expression: "user" }, SIGNED_IN)).toEqual({ outcome: "render" });
  expect(filterOutcome({ mode: "include", expression: "user" }, { page: {} })).toEqual({ outcome: "omit" });
});

test("filterOutcome gives the error message of a throw", () => {
  const result = filterOutcome({ mode: "include", expression: "user.role" }, { page: {} });

  expect(result).toEqual({ error: expect.stringContaining("role") });
});

test("filterOutcome writes no console log for a throw", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  filterOutcome({ mode: "include", expression: "user.role" }, { page: {} });

  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});
