import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll, whileOutboxInsertsFail } from "./client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("./client")).testDb,
}));

const { requestCdnTagPurge, requestCdnPurgeEverything } = await import("NextPress/cdn/cdnTags");
const { CRON_WAKE_CHANNEL } = await import("NextPress/cron/cronWakeNotify");
const { CDN_PURGE_JOB_KEY } = await import("NextPress/cdn/purgeJob");

beforeEach(async () => {
  await truncateAll();
  process.env.CDN_CACHE = "1";
  process.env.CLOUDFLARE_CACHE_PURGE_TOKEN = "purge-token";
  process.env.CLOUDFLARE_ZONE_ID = "zone-1";
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
});

afterEach(() => {
  delete process.env.NEXTPRESS_MULTI_INSTANCE;
});

afterAll(closeTestDb);

async function wakeEvents(): Promise<unknown[]> {
  const rows = await rawTestSql`select payload from outbox_events where channel = ${CRON_WAKE_CHANNEL} order by id`;
  return rows.map((row) => row.payload);
}

test("a purge request tells the other instances to wake the purge job", async () => {
  await requestCdnTagPurge("layout:blog");

  expect(await wakeEvents()).toEqual([{ jobKey: CDN_PURGE_JOB_KEY }]);
});

test("a purge of everything tells the other instances too", async () => {
  await requestCdnPurgeEverything();

  expect(await wakeEvents()).toEqual([{ jobKey: CDN_PURGE_JOB_KEY }]);
});

test("a single instance records no event", async () => {
  delete process.env.NEXTPRESS_MULTI_INSTANCE;

  await requestCdnTagPurge("layout:blog");

  expect(await wakeEvents()).toEqual([]);
});

test("nothing is recorded while the CDN purge is off", async () => {
  delete process.env.CDN_CACHE;

  await requestCdnTagPurge("layout:blog");

  expect(await wakeEvents()).toEqual([]);
});

// The event is part of the write: the other instances must not miss a purge that was saved.
test("a purge request and its event are saved together", async () => {
  await whileOutboxInsertsFail(async () => {
    await expect(requestCdnTagPurge("layout:blog")).rejects.toThrow();
  });

  const queued = await rawTestSql`select id from cdn_purge_actions`;
  expect(queued).toEqual([]);
});
