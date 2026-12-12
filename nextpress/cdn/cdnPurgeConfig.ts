// The CDN purge settings, read from the environment on every call so a test or a restart sees a change.

const SECONDS_IN_MINUTE = 60;
const DIVISORS_OF_MINUTE = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60];

const SECONDS_IN_HOUR = 3600;
const DEFAULT_CACHE_HOURS = 24;
const DEFAULT_DELAY_SECONDS = 10;
const DEFAULT_REQUESTS_PER_MINUTE = 5;
const DEFAULT_TAGS_PER_REQUEST = 100;

export interface CdnPurgeSettings {
  delaySeconds: number;
  requestsPerMinute: number;
  tagsPerRequest: number;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

// How long Cloudflare keeps a cached page, in seconds for the header.
export function cdnCacheSeconds(): number {
  return positiveInteger(process.env.CDN_CACHE_HOURS, DEFAULT_CACHE_HOURS) * SECONDS_IN_HOUR;
}

// Names of the env values that the CDN purge needs and that are not set.
export function missingCdnPurgeEnv(): string[] {
  const cacheOff = process.env.CDN_CACHE !== "1" ? ["CDN_CACHE"] : [];
  const unset = ["CLOUDFLARE_CACHE_PURGE_TOKEN", "CLOUDFLARE_ZONE_ID"].filter((name) => !process.env[name]);
  return [...cacheOff, ...unset];
}

export function isCdnPurgeOn(): boolean {
  return missingCdnPurgeEnv().length === 0;
}

export function cdnPurgeSettings(): CdnPurgeSettings {
  return {
    delaySeconds: positiveInteger(process.env.CDN_PURGE_DELAY_SECONDS, DEFAULT_DELAY_SECONDS),
    requestsPerMinute: positiveInteger(process.env.CDN_PURGE_REQUESTS_PER_MINUTE, DEFAULT_REQUESTS_PER_MINUTE),
    tagsPerRequest: positiveInteger(process.env.CDN_PURGE_TAGS_PER_REQUEST, DEFAULT_TAGS_PER_REQUEST),
  };
}

// The smallest divisor of 60 that does not go over the request limit, so the cron fires on the same seconds each minute.
export function purgeIntervalSeconds(requestsPerMinute: number): number {
  const needed = Math.ceil(SECONDS_IN_MINUTE / requestsPerMinute);
  return DIVISORS_OF_MINUTE.find((divisor) => divisor >= needed) ?? SECONDS_IN_MINUTE;
}

// The most seconds that a queued purge waits before the job sends it.
export function purgeWaitSeconds(): number {
  const settings = cdnPurgeSettings();
  return settings.delaySeconds + purgeIntervalSeconds(settings.requestsPerMinute);
}

// node-cron has a seconds field. A full minute has to be written as second 0.
export function purgeSchedule(requestsPerMinute: number): string {
  const interval = purgeIntervalSeconds(requestsPerMinute);
  if (interval === 60) return "0 * * * * *";
  if (interval === 1) return "* * * * * *";
  return `*/${interval} * * * * *`;
}
