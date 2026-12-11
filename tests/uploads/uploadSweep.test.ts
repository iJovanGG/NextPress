import { describe, expect, test, vi } from "vitest";

vi.mock("NextPress/db/client", () => ({ db: {} }));

const cronAddMock = vi.fn();

const { runUploadSweepJob, registerUploadSweep } = await import("NextPress/uploads/uploadSweep");
const { UPLOAD_SWEEP_KEY } = await import("NextPress/uploads/uploadSweepWake");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");
const { CORE_KEY } = await import("NextPress/addons/types");
const { UPLOAD_EXPIRY_SECONDS } = await import("NextPress/media/uploadFlags");

vi.spyOn(nextpressRegistries.cron, "add").mockImplementation((owner, key, declaration) =>
  cronAddMock(owner, key, declaration)
);

describe("registration", () => {
  // Derived from the presign's life rather than written twice: sweeping more
  // often than a URL lapses would find records whose bytes may still be arriving.
  test("schedules on the upload expiry", () => {
    registerUploadSweep();

    expect(cronAddMock).toHaveBeenCalledWith(
      CORE_KEY,
      UPLOAD_SWEEP_KEY,
      expect.objectContaining({
        schedule: `*/${Math.round(UPLOAD_EXPIRY_SECONDS / 60)} * * * *`,
      })
    );
  });

  test("runs the sweep job", () => {
    registerUploadSweep();

    const declaration = cronAddMock.mock.calls[0][2] as { run: unknown };
    expect(declaration.run).toBe(runUploadSweepJob);
  });
});
