import { beforeEach, describe, expect, test, vi } from "vitest";

const scheduleMock = vi.fn();

vi.mock("node-cron", () => ({
  default: {
    schedule: (expression: string, fn: (context: object) => unknown) => scheduleMock(expression, fn),
    validate: () => true,
  },
}));

const { cronJobStates, countEmptyRun, resetEmptyRuns, wakeCronJob } = await import("NextPress/cron/cronJobStates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

const EVERY_MINUTE = "* * * * *";

function task(status = "idle") {
  return { stop: vi.fn(), start: vi.fn(), getStatus: vi.fn(() => status) };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const job of nextpressRegistries.cron.values()) nextpressRegistries.cron.remove(job.key);
  cronJobStates.clear();
  scheduleMock.mockReset();
  scheduleMock.mockImplementation(() => task());
});

describe("empty runs", () => {
  test("a job below the threshold keeps running", () => {
    const running = task();

    countEmptyRun("sweep", 3, running);
    countEmptyRun("sweep", 3, running);

    expect(running.stop).not.toHaveBeenCalled();
  });

  test("the run that reaches the threshold stops the job and logs it", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const running = task();

    for (let run = 0; run < 3; run++) countEmptyRun("sweep", 3, running);

    expect(running.stop).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('[nextpress] cron job "sweep" stopped after 3 empty runs');
  });

  test("a run that did work starts the count again", () => {
    const running = task();

    countEmptyRun("sweep", 3, running);
    countEmptyRun("sweep", 3, running);
    resetEmptyRuns("sweep");
    countEmptyRun("sweep", 3, running);

    expect(running.stop).not.toHaveBeenCalled();
  });
});

describe("wake", () => {
  test("starts a stopped job, resets its count and logs it", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const stopped = task("stopped");
    scheduleMock.mockReturnValue(stopped);
    nextpressRegistries.cron.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });
    cronJobStates.set("sweep", { emptyRuns: 3 });

    wakeCronJob("sweep");

    expect(stopped.start).toHaveBeenCalled();
    expect(cronJobStates.get("sweep")?.emptyRuns).toBe(0);
    expect(log).toHaveBeenCalledWith('[nextpress] cron job "sweep" woke up');
  });

  // Every upload and purge request wakes the job, so a running job stays silent.
  test("a running job only resets its count and logs nothing", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const running = task("idle");
    scheduleMock.mockReturnValue(running);
    nextpressRegistries.cron.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });
    cronJobStates.set("sweep", { emptyRuns: 2 });

    wakeCronJob("sweep");

    expect(running.start).not.toHaveBeenCalled();
    expect(cronJobStates.get("sweep")?.emptyRuns).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });

  // The CDN purge job is not registered while the purge is off.
  test("an unknown key does nothing", () => {
    expect(() => wakeCronJob("never-registered")).not.toThrow();
    expect(cronJobStates.has("never-registered")).toBe(false);
  });
});

// A job counts after its last await. A wake that came during the run must not be undone.
describe("a wake during a run", () => {
  test("the run counts from the reset value and the job keeps running", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const running = task();
    scheduleMock.mockReturnValue(running);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    nextpressRegistries.cron.add("core", "sweep", {
      schedule: EVERY_MINUTE,
      run: async (context) => {
        await gate;
        countEmptyRun("sweep", 3, context.task);
      },
    });
    cronJobStates.set("sweep", { emptyRuns: 2 });

    const fired = scheduleMock.mock.calls[0][1]({});
    wakeCronJob("sweep");
    release();
    await fired;

    expect(running.stop).not.toHaveBeenCalled();
    expect(cronJobStates.get("sweep")?.emptyRuns).toBe(1);
  });
});
