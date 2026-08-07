// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { CpanelRoot } from "NextPress/cpanel-components/theme/CpanelRoot";
import ThemeToggleButton from "NextPress/cpanel-components/theme/ThemeToggleButton";

afterEach(() => {
  cleanup();
  document.documentElement.className = "";
});

function renderRoot(initialTheme: "light" | "dark" | undefined) {
  return render(
    <CpanelRoot initialTheme={initialTheme} portalClassName="portal" className="box">
      <ThemeToggleButton className="item" />
    </CpanelRoot>
  );
}

test("a dark theme puts the class cpanel-dark on the box and on html", () => {
  const { container } = renderRoot("dark");

  expect(container.firstElementChild?.classList.contains("cpanel-dark")).toBe(true);
  expect(document.documentElement.classList.contains("cpanel-dark")).toBe(true);
});

test("a light theme puts the class cpanel-light on the box and on html", () => {
  const { container } = renderRoot("light");

  expect(container.firstElementChild?.classList.contains("cpanel-light")).toBe(true);
  expect(document.documentElement.classList.contains("cpanel-light")).toBe(true);
});

test("no chosen theme sets no theme class, so the OS decides", () => {
  const { container } = renderRoot(undefined);

  expect(container.firstElementChild?.className).not.toMatch(/cpanel-(dark|light)/);
  expect(document.documentElement.className).not.toMatch(/cpanel-(dark|light)/);
});

test("the cpanel does not use the dark class", () => {
  const { container } = renderRoot("dark");

  expect(container.firstElementChild?.classList.contains("dark")).toBe(false);
  expect(document.documentElement.classList.contains("dark")).toBe(false);
});

test("the toggle switches the class", () => {
  const { container } = renderRoot("dark");

  fireEvent.click(screen.getByRole("menuitem"));

  expect(container.firstElementChild?.classList.contains("cpanel-light")).toBe(true);
  expect(container.firstElementChild?.classList.contains("cpanel-dark")).toBe(false);
  expect(document.documentElement.classList.contains("cpanel-light")).toBe(true);
});

test("leaving the cpanel removes the theme class from html", () => {
  const { unmount } = renderRoot("dark");

  unmount();

  expect(document.documentElement.classList.contains("cpanel-dark")).toBe(false);
});
