import { LRUCache } from "lru-cache";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface WindowCount {
  windowMs: number;
  // The number of the window that `current` counts: floor(time / windowMs).
  windowIndex: number;
  current: number;
  previous: number;
}

const MAX_KEYS = 20_000;

// A sliding window counter: the hits of the previous window count less as the current window goes on.
// The counts live in this process only, so a restart resets them and two instances count apart.
export class SlidingWindowRateLimiter {
  private readonly counts = new LRUCache<string, WindowCount>({ max: MAX_KEYS });

  hit(key: string, limit: number, windowSeconds: number): RateLimitResult {
    const windowMs = windowSeconds * 1000;
    const now = Date.now();
    const count = this.currentCount(key, windowMs, now);
    const fraction = (now - count.windowIndex * windowMs) / windowMs;

    // A hit counts only when it fits, so a blocked visitor is free as soon as the window moves.
    if (estimate(count, fraction) + 1 <= limit) {
      count.current += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return { allowed: false, retryAfterSeconds: waitSeconds(count, fraction, limit, windowMs) };
  }

  // Drops the count of the key, so its next hit starts at zero.
  clear(key: string): void {
    this.counts.delete(key);
  }

  private currentCount(key: string, windowMs: number, now: number): WindowCount {
    const windowIndex = Math.floor(now / windowMs);
    const stored = this.counts.get(key);

    if (!stored || stored.windowMs !== windowMs) return this.store(key, { windowMs, windowIndex, current: 0, previous: 0 });
    if (stored.windowIndex === windowIndex) return stored;

    const previous = stored.windowIndex === windowIndex - 1 ? stored.current : 0;
    return this.store(key, { windowMs, windowIndex, current: 0, previous });
  }

  // The entry may drop after two windows: by then it counts nothing.
  private store(key: string, count: WindowCount): WindowCount {
    this.counts.set(key, count, { ttl: count.windowMs * 2 });
    return count;
  }
}

function estimate(count: WindowCount, fraction: number): number {
  return count.previous * (1 - fraction) + count.current;
}

// The time until `estimate + 1 <= limit` holds again. It first looks in the current window,
// then in the next window, where the current count becomes the previous count.
function waitSeconds(count: WindowCount, fraction: number, limit: number, windowMs: number): number {
  const room = limit - 1;
  if (room < 0) return Math.ceil(windowMs / 1000);

  if (count.previous > 0 && room >= count.current) {
    const neededFraction = 1 - (room - count.current) / count.previous;
    return secondsOf(neededFraction - fraction, windowMs);
  }

  const toNextWindow = 1 - fraction;
  const neededFraction = count.current === 0 ? 0 : Math.max(0, 1 - room / count.current);
  return secondsOf(toNextWindow + neededFraction, windowMs);
}

function secondsOf(windowFraction: number, windowMs: number): number {
  // Whole milliseconds first: float error such as 110.00000000000001 s must not round up to 111 s.
  const milliseconds = Math.round(windowFraction * windowMs);
  return Math.max(1, Math.ceil(milliseconds / 1000));
}
