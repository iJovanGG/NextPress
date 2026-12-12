// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderLayoutSettings from "NextPress/page-builder/components/BuilderLayoutSettings";

vi.mock("NextPress/page-builder/actions", () => ({ purgePageCdn: vi.fn() }));

afterEach(cleanup);

function open(missingCount = 2) {
  const handlers = { onPurge: vi.fn(), onReset: vi.fn(), onClose: vi.fn(), exportContent: () => "" };
  render(<BuilderLayoutSettings missingCount={missingCount} {...handlers} />);
  return handlers;
}

test("Export page content copies the exported text and says Copied", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<BuilderLayoutSettings missingCount={0} onPurge={vi.fn()} onReset={vi.fn()} onClose={vi.fn()} exportContent={() => "{}"} />);

  fireEvent.click(screen.getByRole("button", { name: "Export page content" }));

  expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith("{}");
});

test("Export page content shows an error when the clipboard refuses the text", async () => {
  const writeText = vi.fn(() => Promise.reject(new Error("blocked")));
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<BuilderLayoutSettings missingCount={0} onPurge={vi.fn()} onReset={vi.fn()} onClose={vi.fn()} exportContent={() => "{}"} />);

  fireEvent.click(screen.getByRole("button", { name: "Export page content" }));

  expect((await screen.findByRole("alert")).textContent).toContain("The content was not copied");
});

test("the modal is named Layout settings", () => {
  open();

  expect(screen.getByRole("dialog", { name: "Layout settings" })).toBeTruthy();
  expect(screen.getByText("Layout settings")).toBeTruthy();
});

test("it shows the Advanced content with no tab row and no page fields", () => {
  open();

  expect(screen.queryByRole("tablist")).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByLabelText("Title")).toBeNull();
  expect(screen.getByRole("button", { name: "Remove 2 missing elements" })).toBeTruthy();
});

test("it has no OK and no Cancel, only the close button", () => {
  const { onClose } = open();

  expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Close layout settings" }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("Reset to default comes below the purge button and calls the reset", () => {
  const { onReset } = open();
  const purge = screen.getByRole("button", { name: "Remove 2 missing elements" });
  const reset = screen.getByRole("button", { name: "Reset to default" });

  expect(purge.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.click(reset);
  expect(onReset).toHaveBeenCalledTimes(1);
});

test("the purge button calls the purge at once and is disabled at 0", () => {
  const { onPurge } = open(3);
  fireEvent.click(screen.getByRole("button", { name: "Remove 3 missing elements" }));
  expect(onPurge).toHaveBeenCalledTimes(1);

  cleanup();
  open(0);
  expect((screen.getByRole("button", { name: "Remove 0 missing elements" }) as HTMLButtonElement).disabled).toBe(true);
});
