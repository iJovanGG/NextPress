import { LRUCache } from "lru-cache";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

// The TTL bounds staleness for a write that no purge reaches: an addon write inside its own transaction.
const TTL_MS = 60_000;

// A page holds its whole content tree, so the ceiling is lower than for single settings.
const MAX_ENTRIES = 500;

// Boxed because lru-cache cannot store a bare undefined, and "no such page" is cached like any other answer.
interface Entry {
  value: unknown;
}

export interface PageContentCacheState {
  entries: LRUCache<string, Entry>;
  // Raised by each purge, so a read that began before it does not store what it read.
  generation: number;
}

const state = (nextpressCaches.pageContent ??= {
  entries: new LRUCache<string, Entry>({ max: MAX_ENTRIES, ttl: TTL_MS, ttlAutopurge: true }),
  generation: 0,
});

// The cached value is shared by every request, so a caller must not change it.
export async function cachedPageContent<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = state.entries.get(key);
  if (hit) return hit.value as T;

  const generation = state.generation;
  const value = await load();
  if (state.generation === generation) state.entries.set(key, { value });
  return value;
}

// This process only. recordPageContentChange tells the other instances.
export function purgePageContent(): void {
  state.entries.clear();
  state.generation += 1;
}
