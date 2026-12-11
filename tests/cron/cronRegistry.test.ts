import { describe, expect, test, vi, beforeEach } from "vitest";

const scheduleMock = vi.fn();
const validateMock = vi.fn();

vi.mock("node-cron", () => ({
  default: {
    schedule: (expression: string, fn: (context: object) => unknown) =>
      scheduleMock(expression, fn),
    validate: (expression: string) => validateMock(expression),
  },
}));

const { CronRegistry } = await import("NextPress/cron/cronRegistry");

const registry = new CronRegistry();

const EVERY_MINUTE = "* * * * *";

// One per schedule() call, so a test can assert which timer was stopped.
function task(status = "idle") {
  return { stop: vi.fn(), start: vi.fn(), getStatus: vi.fn(() => status) };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const job of registry.values()) registry.remove(job.key);

  scheduleMock.mockReset();
  validateMock.mockReset();
  validateMock.mockReturnValue(true);
  scheduleMock.mockImplementation(() => task());
});

describe("scheduling", () => {
  test("schedules the job and keeps the running task", () => {
    const running = task();
    scheduleMock.mockReturnValue(running);

    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });

    expect(scheduleMock).toHaveBeenCalledWith(
      EVERY_MINUTE,
      expect.any(Function)
    );
    expect(registry.find("sweep")?.runningCronJob).toBe(running);
    expect(registry.find("sweep")?.owner).toBe("core");
  });

  // An invalid expression must fail where it is declared, not fire never and
  // leave someone wondering why the job is silent.
  test("refuses an invalid schedule", () => {
    validateMock.mockReturnValue(false);

    expect(() =>
      registry.add("core", "sweep", { schedule: "nonsense", run: vi.fn() })
    ).toThrow(/invalid schedule/);

    expect(scheduleMock).not.toHaveBeenCalled();
    expect(registry.find("sweep")).toBeUndefined();
  });
});

describe("replacement", () => {
  // The whole reason the task is stored: an overwritten key would otherwise
  // leave a live timer nothing points at, firing forever.
  test("stops the old task when a key is re-registered", () => {
    const first = task();
    const second = task();
    scheduleMock.mockReturnValueOnce(first).mockReturnValueOnce(second);

    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.add("core", "sweep", { schedule: "*/5 * * * *", run: vi.fn() });

    expect(first.stop).toHaveBeenCalled();
    expect(second.stop).not.toHaveBeenCalled();
    expect(registry.find("sweep")?.runningCronJob).toBe(second);
    expect(registry.values()).toHaveLength(1);
  });
});

describe("removal", () => {
  test("stops the task and forgets the key", () => {
    const running = task();
    scheduleMock.mockReturnValue(running);

    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.remove("sweep");

    expect(running.stop).toHaveBeenCalled();
    expect(registry.find("sweep")).toBeUndefined();
  });

  // deleteAddon drops a whole owner, so removing one key must not take its
  // siblings with it.
  test("removing one key leaves the owner's others running", () => {
    const first = task();
    const second = task();
    scheduleMock.mockReturnValueOnce(first).mockReturnValueOnce(second);

    registry.add("core", "one", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.add("core", "two", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.remove("one");

    expect(first.stop).toHaveBeenCalled();
    expect(second.stop).not.toHaveBeenCalled();
    expect(registry.find("two")).toBeDefined();
  });

  test("removing an owner stops every task it scheduled", () => {
    const mine = task();
    const theirs = task();
    scheduleMock.mockReturnValueOnce(mine).mockReturnValueOnce(theirs);

    registry.add("core", "one", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.add("addon", "two", { schedule: EVERY_MINUTE, run: vi.fn() });
    registry.removeOwner("core");

    expect(mine.stop).toHaveBeenCalled();
    expect(theirs.stop).not.toHaveBeenCalled();
    expect(registry.find("one")).toBeUndefined();
    expect(registry.find("two")).toBeDefined();
  });

  test("removing an unknown key is not an error", () => {
    expect(() => registry.remove("never-registered")).not.toThrow();
  });
});

// node-cron does not catch, and a rejection inside a timer has no request to
// fail -- it would take the process down.
describe("failure containment", () => {
  test("swallows a rejecting job", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let fired: (() => Promise<void>) | undefined;
    scheduleMock.mockImplementation((_: string, fn: () => Promise<void>) => {
      fired = fn;
      return task();
    });

    registry.add("core", "sweep", {
      schedule: EVERY_MINUTE,
      run: () => Promise.reject(new Error("boom")),
    });

    await expect(fired!()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("run context", () => {
  // The job stops itself through the task that the registry holds.
  test("passes the held task to the job", async () => {
    const running = task();
    scheduleMock.mockReturnValue(running);
    const run = vi.fn();

    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run });
    await scheduleMock.mock.calls[0][1]({ date: new Date(0) });

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ task: running, date: new Date(0) }));
  });
});

describe("start", () => {
  test("starts a stopped task", () => {
    const stopped = task("stopped");
    scheduleMock.mockReturnValue(stopped);
    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });

    expect(registry.start("sweep")).toBe(true);
    expect(stopped.start).toHaveBeenCalled();
  });

  test("leaves a running task alone", () => {
    const running = task("idle");
    scheduleMock.mockReturnValue(running);
    registry.add("core", "sweep", { schedule: EVERY_MINUTE, run: vi.fn() });

    expect(registry.start("sweep")).toBe(false);
    expect(running.start).not.toHaveBeenCalled();
  });

  test("an unknown key starts nothing", () => {
    expect(registry.start("never-registered")).toBe(false);
  });
});
