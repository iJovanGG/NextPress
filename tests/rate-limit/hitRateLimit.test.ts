import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clearRateLimit, hitRateLimit } from "NextPress/rate-limit/hitRateLimit";

// The limiter is shared, so each test uses its own key.
let keyCount = 0;
function newKey(): string {
  keyCount += 1;
  return `test-key-${keyCount}`;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

test("hits up to the limit are allowed and the next hit is blocked", () => {
  const key = newKey();

  for (let hit = 0; hit < 3; hit++) {
    expect(hitRateLimit(key, 3, 60)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  }

  expect(hitRateLimit(key, 3, 60).allowed).toBe(false);
});

test("a blocked hit tells the caller how long to wait", () => {
  const key = newKey();
  hitRateLimit(key, 1, 60);

  vi.advanceTimersByTime(10_000);

  expect(hitRateLimit(key, 1, 60)).toEqual({ allowed: false, retryAfterSeconds: 110 });
});

test("a blocked hit does not add to the count", () => {
  const key = newKey();
  hitRateLimit(key, 1, 60);
  for (let blocked = 0; blocked < 5; blocked++) hitRateLimit(key, 1, 60);

  vi.advanceTimersByTime(120_000);

  expect(hitRateLimit(key, 1, 60).allowed).toBe(true);
});

test("different keys count separately", () => {
  const first = newKey();
  const second = newKey();
  hitRateLimit(first, 1, 60);

  expect(hitRateLimit(first, 1, 60).allowed).toBe(false);
  expect(hitRateLimit(second, 1, 60).allowed).toBe(true);
});

test("hits of the previous window still count, less each second", () => {
  const key = newKey();
  vi.advanceTimersByTime(50_000);
  for (let hit = 0; hit < 4; hit++) hitRateLimit(key, 4, 60);

  // 20 s into the next window, 2/3 of the previous window still counts: 4 x 2/3 = 2.67.
  vi.advanceTimersByTime(30_000);
  expect(hitRateLimit(key, 4, 60).allowed).toBe(true);
  expect(hitRateLimit(key, 4, 60).allowed).toBe(false);
});

test("the key is free again after two windows", () => {
  const key = newKey();
  hitRateLimit(key, 1, 60);

  vi.advanceTimersByTime(120_000);

  expect(hitRateLimit(key, 1, 60)).toEqual({ allowed: true, retryAfterSeconds: 0 });
});

test("the retry time is exact: a hit after it is allowed, a hit one second before is not", () => {
  const key = newKey();
  for (let hit = 0; hit < 2; hit++) hitRateLimit(key, 2, 60);
  vi.advanceTimersByTime(30_000);

  const { retryAfterSeconds } = hitRateLimit(key, 2, 60);

  vi.advanceTimersByTime((retryAfterSeconds - 1) * 1000);
  expect(hitRateLimit(key, 2, 60).allowed).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(hitRateLimit(key, 2, 60).allowed).toBe(true);
});

test("the cache holds 20000 keys and drops the oldest first", () => {
  const first = newKey();
  hitRateLimit(first, 1, 60);

  for (let index = 0; index < 20_000; index++) hitRateLimit(`flood-${keyCount}-${index}`, 1, 60);

  expect(hitRateLimit(first, 1, 60).allowed).toBe(true);
});

test("a cleared key starts again at zero, also when the previous window had hits", () => {
  const key = newKey();
  hitRateLimit(key, 2, 60);
  vi.advanceTimersByTime(60_000);
  hitRateLimit(key, 2, 60);
  expect(hitRateLimit(key, 2, 60).allowed).toBe(false);

  clearRateLimit(key);

  expect(hitRateLimit(key, 2, 60).allowed).toBe(true);
  expect(hitRateLimit(key, 2, 60).allowed).toBe(true);
});

test("a clear of one key leaves the other keys", () => {
  const cleared = newKey();
  const kept = newKey();
  hitRateLimit(cleared, 1, 60);
  hitRateLimit(kept, 1, 60);

  clearRateLimit(cleared);

  expect(hitRateLimit(kept, 1, 60).allowed).toBe(false);
});

test("a clear of a key with no hits does nothing", () => {
  expect(() => clearRateLimit(newKey())).not.toThrow();
});
