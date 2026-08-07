import { afterEach, expect, test, vi } from "vitest";

vi.mock("NextPress/db/client", () => ({ db: {} }));
import { applyUploadConfirmationPayload } from "NextPress/uploads/uploadConfirmationNotify";
import {
  clearUploadConfirmations,
  waitForUploadConfirmation,
} from "NextPress/uploads/uploadConfirmationCache";

// A payload comes from another process, so none of its shape is guaranteed and
// a malformed one must not stop the drain.

afterEach(() => {
  clearUploadConfirmations();
  vi.restoreAllMocks();
});

test("a verdict from another instance settles the local wait", async () => {
  const waiting = waitForUploadConfirmation("u11");

  applyUploadConfirmationPayload({ uploadId: "u11", outcome: { status: "ready" } });

  await expect(waiting).resolves.toEqual({ status: "ready" });
});

test.each([
  ["a missing uploadId", { outcome: { status: "ready" } }],
  ["an uploadId that is not a string", { uploadId: 11, outcome: { status: "ready" } }],
  ["a missing outcome", { uploadId: "u13" }],
  ["no payload at all", null],
])("%s is ignored rather than thrown", (_label, payload) => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);

  expect(() => applyUploadConfirmationPayload(payload)).not.toThrow();
});
