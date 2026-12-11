import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "./client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("./client")).testDb,
}));

const { runCdnPurge, runCdnPurgeJob, registerCdnPurgeJob, CDN_PURGE_JOB_KEY } = await import("NextPress/cdn/purgeJob");
const { requestCdnTagPurge, requestCdnPurgeEverything } = await import("NextPress/cdn/cdnTags");
const { cronJobStates } = await import("NextPress/cron/cronJobStates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");
const { purgeIntervalSeconds, purgeSchedule } = await import("NextPress/cdn/cdnPurgeConfig");
const { CDN_PURGE_LOCK } = await import("NextPress/db/queries/cdnPurgeActions");
const { cdnPurgeActions } = await import("NextPress/db/schema/cdnPurgeActions");
const { systemState } = await import("NextPress/db/schema/systemState");

const fetchStub = vi.fn();

function cloudflareAnswers(status = 200, body: object = { success: true, errors: [] }) {
  fetchStub.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

beforeEach(async () => {
  await truncateAll();
  fetchStub.mockReset();
  cloudflareAnswers();
  vi.stubGlobal("fetch", fetchStub);
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.CDN_CACHE = "1";
  process.env.CLOUDFLARE_CACHE_PURGE_TOKEN = "purge-token";
  process.env.CLOUDFLARE_ZONE_ID = "zone-1";
  process.env.CDN_PURGE_DELAY_SECONDS = "10";
  process.env.CDN_PURGE_REQUESTS_PER_MINUTE = "5";
  process.env.CDN_PURGE_TAGS_PER_REQUEST = "100";
});

afterEach(() => {
  nextpressRegistries.cron.remove(CDN_PURGE_JOB_KEY);
  cronJobStates.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(closeTestDb);

// Seconds before now, so the action is older than the delay or younger than it.
async function queue(action: string, secondsAgo = 60) {
  await testDb.insert(cdnPurgeActions).values({
    action,
    requestedOn: new Date(Date.now() - secondsAgo * 1000),
  });
}

async function queuedActions(): Promise<string[]> {
  const found = await testDb.select({ action: cdnPurgeActions.action }).from(cdnPurgeActions);
  return found.map((row) => row.action).sort();
}

function sentBodies(): object[] {
  return fetchStub.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string));
}

test("a due tag is sent to Cloudflare and then deleted", async () => {
  await queue("layout:blog");

  await runCdnPurge();

  const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("https://api.cloudflare.com/client/v4/zones/zone-1/purge_cache");
  expect(init.method).toBe("POST");
  expect((init.headers as Record<string, string>).Authorization).toBe("Bearer purge-token");
  expect(sentBodies()).toEqual([{ tags: ["layout:blog"] }]);
  expect(await queuedActions()).toEqual([]);
});

test("a repeated tag is sent once and every copy is deleted", async () => {
  await queue("menu:main");
  await queue("menu:main");
  await queue("layout:blog");

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["menu:main", "layout:blog"] }]);
  expect(await queuedActions()).toEqual([]);
});

test("one request holds at most the tag limit and the rest waits", async () => {
  process.env.CDN_PURGE_TAGS_PER_REQUEST = "2";
  await queue("a:1");
  await queue("a:2");
  await queue("a:3");

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["a:1", "a:2"] }]);
  expect(await queuedActions()).toEqual(["a:3"]);
});

test("an action younger than the delay stays queued", async () => {
  await queue("layout:old", 60);
  await queue("layout:new", 2);

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["layout:old"] }]);
  expect(await queuedActions()).toEqual(["layout:new"]);
});

test("a due page tag is sent alone and deletes every due action", async () => {
  await queue("layout:blog");
  await queue("page");
  await queue("menu:main");
  await queue("menu:new", 2);

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["page"] }]);
  expect(await queuedActions()).toEqual(["menu:new"]);
});

test("a due purge_everything is sent alone and wins over page and tags", async () => {
  await queue("layout:blog");
  await queue("page");
  await queue("purge_everything");
  await queue("menu:new", 2);

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ purge_everything: true }]);
  expect(await queuedActions()).toEqual(["menu:new"]);
});

test("a failed request keeps the actions, logs the status and sets no request time", async () => {
  await queue("layout:blog");
  cloudflareAnswers(429, { success: false, errors: [{ code: 1015, message: "rate limited" }] });

  await runCdnPurge();

  expect(await queuedActions()).toEqual(["layout:blog"]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("429"), expect.anything());
  expect(await testDb.select().from(systemState)).toEqual([]);
});

test("a request that throws keeps the actions", async () => {
  await queue("layout:blog");
  fetchStub.mockRejectedValue(new Error("network down"));

  await runCdnPurge();

  expect(await queuedActions()).toEqual(["layout:blog"]);
  expect(console.error).toHaveBeenCalled();
});

test("a success answer that says success false keeps the actions", async () => {
  await queue("layout:blog");
  cloudflareAnswers(200, { success: false, errors: [{ message: "bad" }] });

  await runCdnPurge();

  expect(await queuedActions()).toEqual(["layout:blog"]);
});

test("a run inside the interval of the last request sends nothing", async () => {
  await queue("layout:blog");
  await runCdnPurge();
  await queue("layout:news");

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["layout:blog"] }]);
  expect(await queuedActions()).toEqual(["layout:news"]);
});

test("a run after the interval sends again", async () => {
  await queue("layout:blog");
  await runCdnPurge();
  await queue("layout:news");
  await testDb.update(systemState).set({ value: new Date(Date.now() - 60_000).toISOString() });

  await runCdnPurge();

  expect(sentBodies()).toEqual([{ tags: ["layout:blog"] }, { tags: ["layout:news"] }]);
});

test("an instance that does not get the lock sends nothing", async () => {
  await queue("layout:blog");
  let release = () => {};
  const holding = new Promise<void>((resolve) => (release = resolve));
  const locked = new Promise<void>((resolveLocked) => {
    void rawTestSql.begin(async (holder) => {
      await holder`select pg_advisory_xact_lock(hashtext(${CDN_PURGE_LOCK}))`;
      resolveLocked();
      await holding;
    });
  });
  await locked;

  await runCdnPurge();
  release();

  expect(fetchStub).not.toHaveBeenCalled();
  expect(await queuedActions()).toEqual(["layout:blog"]);
});

test("the job does nothing while the CDN purge is off", async () => {
  await queue("layout:blog");
  delete process.env.CLOUDFLARE_ZONE_ID;

  await runCdnPurge();

  expect(fetchStub).not.toHaveBeenCalled();
  expect(await queuedActions()).toEqual(["layout:blog"]);
});

test("the interval is the smallest divisor of 60 that keeps the request limit", () => {
  expect(purgeIntervalSeconds(5)).toBe(12);
  expect(purgeIntervalSeconds(7)).toBe(10);
  expect(purgeIntervalSeconds(1)).toBe(60);
  expect(purgeIntervalSeconds(3)).toBe(20);
  expect(purgeIntervalSeconds(100)).toBe(1);
});

test("the schedule runs every interval, with a seconds field", () => {
  expect(purgeSchedule(5)).toBe("*/12 * * * * *");
  expect(purgeSchedule(1)).toBe("0 * * * * *");
  expect(purgeSchedule(100)).toBe("* * * * * *");
});

// The registry hands a job its own task. A spy stands in for it.
function runContext() {
  const stop = vi.fn();
  return { context: { task: { stop } } as unknown as Parameters<typeof runCdnPurgeJob>[0], stop };
}

test("the job stops after ten runs that sent no request", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { context, stop } = runContext();

  for (let run = 0; run < 9; run++) await runCdnPurgeJob(context);
  expect(stop).not.toHaveBeenCalled();

  await runCdnPurgeJob(context);
  expect(stop).toHaveBeenCalledTimes(1);
});

test("a run that sends a request starts the count again", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { context, stop } = runContext();

  for (let run = 0; run < 9; run++) await runCdnPurgeJob(context);
  await queue("layout:blog");
  await runCdnPurgeJob(context);
  for (let run = 0; run < 9; run++) await runCdnPurgeJob(context);

  expect(stop).not.toHaveBeenCalled();
});

// Failed actions stay queued, so the job must stay alive to retry them.
test("a request that Cloudflare refuses does not count as an empty run", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { context, stop } = runContext();
  await queue("layout:blog");
  cloudflareAnswers(429, { success: false, errors: [] });

  for (let run = 0; run < 12; run++) await runCdnPurgeJob(context);

  expect(stop).not.toHaveBeenCalled();
});

// An action that waits for its delay is work. The job must still run when the delay passes.
test("a long purge delay makes the job wait longer before it stops", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  process.env.CDN_PURGE_DELAY_SECONDS = "600";
  const { context, stop } = runContext();

  for (let run = 0; run < 51; run++) await runCdnPurgeJob(context);
  expect(stop).not.toHaveBeenCalled();

  await runCdnPurgeJob(context);
  expect(stop).toHaveBeenCalledTimes(1);
});

// A run inside the interval did not read the queue, so it cannot say that the queue is empty.
test("a run inside the interval of the last request is not an empty run", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { context, stop } = runContext();
  await queue("layout:blog");
  await runCdnPurgeJob(context);

  for (let run = 0; run < 12; run++) await runCdnPurgeJob(context);

  expect(stop).not.toHaveBeenCalled();
});

test("a run that does not get the lock is not an empty run", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { context, stop } = runContext();
  let release = () => {};
  const holding = new Promise<void>((resolve) => (release = resolve));
  const locked = new Promise<void>((resolveLocked) => {
    void rawTestSql.begin(async (holder) => {
      await holder`select pg_advisory_xact_lock(hashtext(${CDN_PURGE_LOCK}))`;
      resolveLocked();
      await holding;
    });
  });
  await locked;

  for (let run = 0; run < 12; run++) await runCdnPurgeJob(context);
  release();

  expect(stop).not.toHaveBeenCalled();
});

test("a purge request starts a stopped job", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  registerCdnPurgeJob();
  const task = nextpressRegistries.cron.find(CDN_PURGE_JOB_KEY)!.runningCronJob;
  task.stop();

  await requestCdnTagPurge("layout:blog");

  expect(task.getStatus()).not.toBe("stopped");
});

test("a purge of everything starts a stopped job", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  registerCdnPurgeJob();
  const task = nextpressRegistries.cron.find(CDN_PURGE_JOB_KEY)!.runningCronJob;
  task.stop();

  await requestCdnPurgeEverything();

  expect(task.getStatus()).not.toBe("stopped");
});
