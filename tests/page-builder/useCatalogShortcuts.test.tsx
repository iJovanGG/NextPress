// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useCatalogShortcuts } from "NextPress/page-builder/hooks/useCatalogShortcuts";

function Harness({
  startOpen = false,
  modal = false,
  onReveal = () => {},
}: {
  startOpen?: boolean;
  modal?: boolean;
  onReveal?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const searchRef = useRef<HTMLInputElement>(null);
  const reveal = useCatalogShortcuts({ open, setOpen, searchRef, onReveal });

  return (
    <>
      <button type="button" onClick={reveal}>
        Reveal
      </button>
      <span data-testid="state">{open ? "open" : "closed"}</span>
      {open && <input ref={searchRef} aria-label="Search elements" />}
      <input aria-label="Other field" />
      <button type="button">A button</button>
      {modal && <div role="dialog" aria-modal="true" />}
    </>
  );
}

afterEach(cleanup);

const state = () => screen.getByTestId("state").textContent;
const search = () => screen.queryByLabelText("Search elements");

function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body) {
  let notPrevented = true;
  act(() => {
    notPrevented = fireEvent.keyDown(target, { key, ...init });
  });
  return !notPrevented;
}

test("Ctrl+E opens a closed catalog and blocks the browser default", () => {
  render(<Harness />);

  expect(press("e", { ctrlKey: true })).toBe(true);
  expect(state()).toBe("open");
});

test("Cmd+E opens the catalog too", () => {
  render(<Harness />);

  press("e", { metaKey: true });

  expect(state()).toBe("open");
});

test("Ctrl+E leaves an open catalog open", () => {
  render(<Harness startOpen />);

  press("e", { ctrlKey: true });

  expect(state()).toBe("open");
});

test("plain E does nothing", () => {
  render(<Harness />);

  press("e");

  expect(state()).toBe("closed");
});

test("Ctrl+F opens a closed catalog and focuses its search", () => {
  render(<Harness />);

  expect(press("f", { ctrlKey: true })).toBe(true);

  expect(state()).toBe("open");
  expect(document.activeElement).toBe(search());
});

test("Ctrl+F focuses the search of an open catalog", () => {
  render(<Harness startOpen />);

  press("f", { ctrlKey: true });

  expect(document.activeElement).toBe(search());
});

test("Ctrl+E and Ctrl+F work when a text field has focus", () => {
  render(<Harness />);
  const other = screen.getByLabelText("Other field");
  other.focus();

  press("e", { ctrlKey: true }, other);
  expect(state()).toBe("open");

  other.focus();
  press("f", { ctrlKey: true }, other);
  expect(document.activeElement).toBe(search());
});

test("a letter typed with no focus moves focus to the search of an open catalog", () => {
  render(<Harness startOpen />);

  press("a");

  expect(document.activeElement).toBe(search());
});

test("a digit and a space move focus to the search too", () => {
  render(<Harness startOpen />);

  press("7");
  expect(document.activeElement).toBe(search());

  (document.activeElement as HTMLElement).blur();
  press(" ");
  expect(document.activeElement).toBe(search());
});

test("a letter typed in a text field stays in that field", () => {
  render(<Harness startOpen />);
  const other = screen.getByLabelText("Other field");
  other.focus();

  press("a", {}, other);

  expect(document.activeElement).toBe(other);
});

test("a letter does not open a closed catalog", () => {
  render(<Harness />);

  press("a");

  expect(state()).toBe("closed");
});

test("a key with Ctrl, Cmd, or Alt does not move focus to the search", () => {
  render(<Harness startOpen />);

  press("a", { ctrlKey: true });
  press("a", { metaKey: true });
  press("a", { altKey: true });

  expect(document.activeElement).not.toBe(search());
});

test("a named key such as Enter does not move focus to the search", () => {
  render(<Harness startOpen />);

  press("Enter");

  expect(document.activeElement).not.toBe(search());
});

test("no catalog key acts while a modal is open", () => {
  render(<Harness modal />);

  expect(press("e", { ctrlKey: true })).toBe(false);
  expect(press("f", { ctrlKey: true })).toBe(false);
  expect(state()).toBe("closed");
});

test("a letter does not move focus to the search while a modal is open", () => {
  render(<Harness startOpen modal />);

  press("a");

  expect(document.activeElement).not.toBe(search());
});

test("Ctrl+E and Ctrl+F reveal the catalog, so the settings panel over it can close", () => {
  const onReveal = vi.fn();
  render(<Harness startOpen onReveal={onReveal} />);

  press("e", { ctrlKey: true });
  press("f", { ctrlKey: true });

  expect(onReveal).toHaveBeenCalledTimes(2);
});

test("a letter, or a key while a modal is open, does not reveal the catalog", () => {
  const onReveal = vi.fn();
  render(<Harness startOpen modal onReveal={onReveal} />);

  press("a");
  press("e", { ctrlKey: true });

  expect(onReveal).not.toHaveBeenCalled();
});

test("the returned function reveals the catalog and focuses its search, as Ctrl+F does", () => {
  const onReveal = vi.fn();
  render(<Harness onReveal={onReveal} />);

  fireEvent.click(screen.getByRole("button", { name: "Reveal" }));

  expect(onReveal).toHaveBeenCalledTimes(1);
  expect(state()).toBe("open");
  expect(document.activeElement).toBe(search());
});
