import { beforeEach, expect, test, vi } from "vitest";

const world = vi.hoisted(() => ({ multi: true }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));
vi.mock("NextPress/db/client", () => ({ db: {} }));

const { registerOutboxCleanup, OUTBOX_CLEANUP_KEY } = await import("NextPress/sync/outboxCleanup");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

beforeEach(() => {
  nextpressRegistries.cron.remove(OUTBOX_CLEANUP_KEY);
  world.multi = true;
});

test("the cleanup job is registered on a multi-instance install", () => {
  registerOutboxCleanup();

  expect(nextpressRegistries.cron.find(OUTBOX_CLEANUP_KEY)?.schedule).toBe("0 * * * *");
  nextpressRegistries.cron.remove(OUTBOX_CLEANUP_KEY);
});

test("the cleanup job is not registered on a single instance", () => {
  world.multi = false;

  registerOutboxCleanup();

  expect(nextpressRegistries.cron.find(OUTBOX_CLEANUP_KEY)).toBeUndefined();
});
