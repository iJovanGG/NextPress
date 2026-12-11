import { beforeEach, describe, expect, test, vi } from "vitest";

const scheduleMock = vi.fn();

vi.mock("NextPress/db/client", () => ({ db: {} }));

vi.mock("node-cron", () => ({
  default: {
    schedule: (expression: string, fn: (context: object) => unknown) => scheduleMock(expression, fn),
    validate: () => true,
  },
}));

const { applyCronWakePayload, resyncCronJobs } = await import("NextPress/cron/cronWakeNotify");
const { cronJobStates } = await import("NextPress/cron/cronJobStates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

function stoppedTask() {
  return { stop: vi.fn(), start: vi.fn(), getStatus: vi.fn(() => "stopped") };
}

function register(key: string) {
  const task = stoppedTask();
  scheduleMock.mockReturnValueOnce(task);
  nextpressRegistries.cron.add("core", key, { schedule: "* * * * *", run: vi.fn() });
  return task;
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  scheduleMock.mockReset();
  for (const job of nextpressRegistries.cron.values()) nextpressRegistries.cron.remove(job.key);
  cronJobStates.clear();
});

describe("a wake from another instance", () => {
  test("starts the stopped job that the payload names", () => {
    const sweep = register("sweep");
    const purge = register("purge");

    applyCronWakePayload({ jobKey: "sweep" });

    expect(sweep.start).toHaveBeenCalled();
    expect(purge.start).not.toHaveBeenCalled();
  });

  test.each([undefined, null, "sweep", {}, { jobKey: 7 }])("a malformed payload %j warns and wakes nothing", (payload) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sweep = register("sweep");

    applyCronWakePayload(payload);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("cron wake payload"));
    expect(sweep.start).not.toHaveBeenCalled();
  });
});

// Events that were missed cannot be replayed, so every job that has run wakes and checks for work.
describe("a resync", () => {
  test("wakes every job that has a count", () => {
    const sweep = register("sweep");
    const outbox = register("outbox-cleanup");
    cronJobStates.set("sweep", { emptyRuns: 2 });

    resyncCronJobs();

    expect(sweep.start).toHaveBeenCalled();
    expect(outbox.start).not.toHaveBeenCalled();
  });
});
