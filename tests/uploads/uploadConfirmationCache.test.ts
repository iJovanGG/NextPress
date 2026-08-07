import { afterEach, describe, expect, test, vi } from "vitest";
import {
  clearUploadConfirmations,
  settleUploadConfirmation,
  waitForUploadConfirmation,
} from "NextPress/uploads/uploadConfirmationCache";

// The wait is bounded by UPLOAD_EXPIRY_SECONDS, so anything asserting the
// timeout runs on fake timers rather than two real minutes.
const WAIT_MS = 120 * 1000;

afterEach(() => {
  clearUploadConfirmations();
  vi.useRealTimers();
});

describe("waiting after the verdict", () => {
  // The case the whole design exists for: with agent confirmation on the R2
  // event can land before the browser's action reaches the server.
  test("a result settled first is returned without waiting", async () => {
    settleUploadConfirmation("u1", { status: "ready" });

    await expect(waitForUploadConfirmation("u1")).resolves.toEqual({
      status: "ready",
    });
  });
});

describe("waiting before the verdict", () => {
  test("a later settle wakes the waiter", async () => {
    const waiting = waitForUploadConfirmation("u3");
    settleUploadConfirmation("u3", { status: "ready" });

    await expect(waiting).resolves.toEqual({ status: "ready" });
  });

  test("two waiters on one upload both wake", async () => {
    const first = waitForUploadConfirmation("u4");
    const second = waitForUploadConfirmation("u4");
    settleUploadConfirmation("u4", { status: "ready" });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { status: "ready" },
      { status: "ready" },
    ]);
  });

  // The first verdict is the real one; a sweep arriving after the webhook must
  // not overwrite what a waiter was already handed.
  test("a second settle does not change the answer", async () => {
    const waiting = waitForUploadConfirmation("u5");
    settleUploadConfirmation("u5", { status: "ready" });
    settleUploadConfirmation("u5", { status: "failed", reason: "late" });

    await expect(waiting).resolves.toEqual({ status: "ready" });
  });
});

describe("the timeout", () => {
  test("resolves pending rather than rejecting", async () => {
    vi.useFakeTimers();

    const waiting = waitForUploadConfirmation("u6");
    await vi.advanceTimersByTimeAsync(WAIT_MS);

    await expect(waiting).resolves.toEqual({ status: "pending" });
  });

  test("does not fire once the verdict has landed", async () => {
    vi.useFakeTimers();

    const waiting = waitForUploadConfirmation("u7");
    settleUploadConfirmation("u7", { status: "ready" });
    await vi.advanceTimersByTimeAsync(WAIT_MS * 2);

    await expect(waiting).resolves.toEqual({ status: "ready" });
  });
});
