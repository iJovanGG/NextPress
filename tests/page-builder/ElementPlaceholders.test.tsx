// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ElementFailedPlaceholder from "NextPress/page-builder/components/ElementFailedPlaceholder";
import ElementMissingPlaceholder from "NextPress/page-builder/components/ElementMissingPlaceholder";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("outside production the red placeholder shows the element id and the error message", () => {
  vi.stubEnv("NODE_ENV", "development");

  render(<ElementFailedPlaceholder elementId="shop:cart" message="cart is undefined" />);

  const placeholder = screen.getByRole("alert");
  expect(placeholder.textContent).toContain("shop:cart");
  expect(placeholder.textContent).toContain("cart is undefined");
});

test("in production the red placeholder shows only a generic message", () => {
  vi.stubEnv("NODE_ENV", "production");

  render(<ElementFailedPlaceholder elementId="shop:cart" message="cart is undefined" />);

  const placeholder = screen.getByRole("alert");
  expect(placeholder.textContent).toBe("This element failed to render.");
});

test("the yellow placeholder names the stored element id", () => {
  render(<ElementMissingPlaceholder elementId="gone:widget" />);

  expect(screen.getByRole("status").textContent).toBe('Element "gone:widget" is missing from the registry.');
});
