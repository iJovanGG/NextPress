import { LRUCache } from "lru-cache";
import {
  deleteSiteOptions as deleteStoredOptions,
  findSiteOption,
  upsertSiteOptions,
  type SiteOptionPair,
} from "NextPress/db/queries/siteOptions";
import { db } from "NextPress/db/client";
import type { SiteOptionKeyInput } from "./siteOptionKeys";
import { recordSiteOptionsInvalidation } from "./siteOptionsNotify";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

// The bound for an invalidation event that never arrives.
const TTL_MS = 30_000;

// Keys are short and values are single settings, so the ceiling is generous and
// still bounds the cache well under a megabyte.
const MAX_ENTRIES = 1_000;

// A miss is cached as a null value, not an absent entry: on a fresh install most
// reads are unset keys, and caching only hits would query the DB on every render
// for each one. Boxed because lru-cache cannot store a bare null as a value.
export interface SiteOptionEntry {
  value: unknown;
}

const store = (nextpressCaches.siteOptions ??= new LRUCache<string, SiteOptionEntry>({
  max: MAX_ENTRIES,
  ttl: TTL_MS,
  // Without this an entry nobody reads again is held until something evicts it.
  ttlAutopurge: true,
  // Single flight: concurrent reads of one key share the query, and a rejection
  // caches nothing rather than poisoning the key until the TTL expires.
  fetchMethod: async (key) => {
    const stored = await findSiteOption(key);
    return { value: stored === undefined ? null : stored.value };
  },
}));

// A DB failure rejects rather than returning `fallback`: an outage must not be
// indistinguishable from an unset option. The stored value is trusted to have
// the fallback's type: the control that saved it validated it.
export async function getSiteOption<T>(
  key: SiteOptionKeyInput,
  fallback: T
): Promise<T> {
  // Only undefined when a fetch is aborted, which nothing here does.
  const entry = (await store.fetch(key))!;
  return entry.value === null ? fallback : (entry.value as T);
}

// Clears this instance only. A write outside this registry also records the
// outbox event, so the other instances clear theirs.
export function deleteFromCache(...keys: SiteOptionKeyInput[]): void {
  for (const key of keys) store.delete(key);
}

// Invalidates rather than caching what it just sent, so the next read agrees
// with the database rather than with this caller.
export async function updateSiteOptions(
  pairs: SiteOptionPair[]
): Promise<void> {
  if (pairs.length === 0) return;

  const keys = pairs.map((pair) => pair.key);
  await db.transaction(async (tx) => {
    await upsertSiteOptions(pairs, tx);
    await recordSiteOptionsInvalidation(tx, keys);
  });
  deleteFromCache(...keys);
}

export async function updateSiteOption(
  key: SiteOptionKeyInput,
  value: unknown
): Promise<void> {
  await updateSiteOptions([{ key, value }]);
}

export async function deleteSiteOptions(
  keys: SiteOptionKeyInput[]
): Promise<void> {
  if (keys.length === 0) return;

  await db.transaction(async (tx) => {
    await deleteStoredOptions(keys, tx);
    await recordSiteOptionsInvalidation(tx, keys);
  });
  deleteFromCache(...keys);
}

export async function deleteSiteOption(key: SiteOptionKeyInput): Promise<void> {
  await deleteSiteOptions([key]);
}
