import { SlidingWindowRateLimiter, type RateLimitResult } from "./SlidingWindowRateLimiter";

// On globalThis so a module reload in `next dev` and the separate module graphs of Next share one set of counts.
declare global {
  var __NEXTPRESS_RATE_LIMITER__: SlidingWindowRateLimiter | undefined;
}

function sharedLimiter(): SlidingWindowRateLimiter {
  globalThis.__NEXTPRESS_RATE_LIMITER__ ??= new SlidingWindowRateLimiter();
  return globalThis.__NEXTPRESS_RATE_LIMITER__;
}

// Counts one hit on `key`. Allowed while fewer than `limit` hits fall in the sliding `windowSeconds`.
// The counts live in this process only: restart resets them, and two instances count apart.
export function hitRateLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  return sharedLimiter().hit(key, limit, windowSeconds);
}

// Drops the hits of `key`, for example after a good login.
export function clearRateLimit(key: string): void {
  sharedLimiter().clear(key);
}
