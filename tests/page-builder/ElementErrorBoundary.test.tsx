// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ElementErrorBoundary from "NextPress/page-builder/components/ElementErrorBoundary";

function Boom({ message }: { message: string }): never {
  throw new Error(message);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("a throwing child shows the fallback and its siblings stay", () => {
  render(
    <div>
      <p>sibling</p>
      <ElementErrorBoundary fallback={<span>fallback</span>}>
        <Boom message="bad" />
      </ElementErrorBoundary>
    </div>
  );

  expect(screen.getByText("fallback")).toBeTruthy();
  expect(screen.getByText("sibling")).toBeTruthy();
});

test("a fallback function gets the error", () => {
  render(
    <ElementErrorBoundary fallback={(error) => <span>failed: {error.message}</span>}>
      <Boom message="bad" />
    </ElementErrorBoundary>
  );

  expect(screen.getByText("failed: bad")).toBeTruthy();
});

test("a null fallback renders nothing", () => {
  const { container } = render(
    <ElementErrorBoundary fallback={null}>
      <Boom message="bad" />
    </ElementErrorBoundary>
  );

  expect(container.innerHTML).toBe("");
});

test("the callback runs once for each caught error", () => {
  const onError = vi.fn();
  const { rerender } = render(
    <ElementErrorBoundary fallback={null} resetKey="a" onError={onError}>
      <Boom message="first" />
    </ElementErrorBoundary>
  );

  expect(onError).toHaveBeenCalledTimes(1);
  expect(onError.mock.calls[0][0].message).toBe("first");

  rerender(
    <ElementErrorBoundary fallback={null} resetKey="a" onError={onError}>
      <Boom message="first" />
    </ElementErrorBoundary>
  );
  expect(onError).toHaveBeenCalledTimes(1);

  rerender(
    <ElementErrorBoundary fallback={null} resetKey="b" onError={onError}>
      <Boom message="second" />
    </ElementErrorBoundary>
  );
  expect(onError).toHaveBeenCalledTimes(2);
  expect(onError.mock.calls[1][0].message).toBe("second");
});

test("a change of the reset key renders the children again", () => {
  const { rerender } = render(
    <ElementErrorBoundary fallback={<span>fallback</span>} resetKey="a">
      <Boom message="bad" />
    </ElementErrorBoundary>
  );
  expect(screen.getByText("fallback")).toBeTruthy();

  rerender(
    <ElementErrorBoundary fallback={<span>fallback</span>} resetKey="b">
      <p>fixed</p>
    </ElementErrorBoundary>
  );

  expect(screen.getByText("fixed")).toBeTruthy();
  expect(screen.queryByText("fallback")).toBeNull();
});

test("the same reset key keeps the fallback", () => {
  const { rerender } = render(
    <ElementErrorBoundary fallback={<span>fallback</span>} resetKey="a">
      <Boom message="bad" />
    </ElementErrorBoundary>
  );

  rerender(
    <ElementErrorBoundary fallback={<span>fallback</span>} resetKey="a">
      <p>fixed</p>
    </ElementErrorBoundary>
  );

  expect(screen.getByText("fallback")).toBeTruthy();
  expect(screen.queryByText("fixed")).toBeNull();
});
