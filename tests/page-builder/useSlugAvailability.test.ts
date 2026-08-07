// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// The hook debounces, so the fake clock stands in for the pause in typing. The
// request counter is what matters: a reply that arrives after the box moved on
// must not become the verdict for what is in it now.
const checkSlugAvailability = vi.hoisted(() => vi.fn());

vi.mock("NextPress/page-builder/actions", () => ({ checkSlugAvailability }));

const { useSlugAvailability } = await import(
  "NextPress/page-builder/hooks/useSlugAvailability"
);

function deferred<T>() {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

// slug, currentSlug, currentId, valid, pageType
function render(slug: string, currentSlug = "current", valid = true) {
  return renderHook(
    (props: { slug: string }) =>
      useSlugAvailability(props.slug, currentSlug, 1, valid, "page"),
    { initialProps: { slug } }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  checkSlugAvailability.mockResolvedValue({ available: true, resolved: "free" });
});

afterEach(() => {
  vi.useRealTimers();
});

test("nothing is sent until typing stops for the debounce", () => {
  const { result } = render("about");

  expect(result.current).toEqual({ kind: "checking" });
  expect(checkSlugAvailability).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(299));
  expect(checkSlugAvailability).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(1));
  expect(checkSlugAvailability).toHaveBeenCalledOnce();
});

test("a keystroke during the wait restarts it rather than firing twice", () => {
  const { rerender } = render("ab");

  act(() => void vi.advanceTimersByTime(200));
  rerender({ slug: "abc" });
  act(() => void vi.advanceTimersByTime(200));

  expect(checkSlugAvailability).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(100));
  expect(checkSlugAvailability).toHaveBeenCalledOnce();
  expect(checkSlugAvailability).toHaveBeenCalledWith("abc", "page", 1);
});

// The reason the hook counts requests at all: resolve the first call last and
// the stale verdict must lose.
test("a slow early reply cannot overwrite the verdict for what is now in the box", async () => {
  const first = deferred<{ available: boolean; resolved: string }>();
  const second = deferred<{ available: boolean; resolved: string }>();
  checkSlugAvailability
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);

  const { result, rerender } = render("first");

  act(() => void vi.advanceTimersByTime(300));
  rerender({ slug: "second" });
  act(() => void vi.advanceTimersByTime(300));

  await act(async () => {
    second.settle({ available: true, resolved: "second" });
    first.settle({ available: false, resolved: "first-suggestion" });
  });

  expect(result.current).toEqual({ kind: "available" });
});

test("an in-flight reply is discarded when the box is emptied", async () => {
  const pending = deferred<{ available: boolean; resolved: string }>();
  checkSlugAvailability.mockReturnValueOnce(pending.promise);

  const { result, rerender } = render("about");

  act(() => void vi.advanceTimersByTime(300));
  rerender({ slug: "" });

  await act(async () => {
    pending.settle({ available: false, resolved: "about-2" });
  });

  expect(result.current).toEqual({ kind: "idle" });
});

test.each([
  ["", "idle"],
  ["current", "available"],
])("%s short-circuits to %s with no round trip", (slug, kind) => {
  const { result } = render(slug);

  act(() => void vi.advanceTimersByTime(300));

  expect(result.current).toMatchObject({ kind });
  expect(checkSlugAvailability).not.toHaveBeenCalled();
});

test("an invalid slug is never sent -- the format is knowable without asking", () => {
  const { result } = render("Not A Slug", "current", false);

  act(() => void vi.advanceTimersByTime(300));

  expect(result.current).toEqual({ kind: "invalid" });
  expect(checkSlugAvailability).not.toHaveBeenCalled();
});

test("a taken slug carries the suggestion the server resolved", async () => {
  checkSlugAvailability.mockResolvedValue({
    available: false,
    resolved: "about-2",
  });

  const { result } = render("about");

  await act(async () => void vi.advanceTimersByTime(300));

  expect(result.current).toEqual({ kind: "taken", suggestion: "about-2" });
});

test("a rejected check reports failed rather than leaving it checking forever", async () => {
  checkSlugAvailability.mockRejectedValue(new Error("offline"));

  const { result } = render("about");

  await act(async () => void vi.advanceTimersByTime(300));

  expect(result.current).toEqual({ kind: "failed" });
});
