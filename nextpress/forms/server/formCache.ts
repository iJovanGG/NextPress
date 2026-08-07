import { LRUCache } from "lru-cache";
import { findForm, type StoredForm } from "NextPress/db/queries/forms";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

const TTL_MS = 30_000;

// Boxed because lru-cache cannot store a bare undefined, and "no such form" is cached too.
interface Entry {
  form: StoredForm | undefined;
}

export interface FormCacheState {
  entries: LRUCache<number, Entry>;
  inFlight: Map<number, Promise<StoredForm | undefined>>;
}

// The TTL bounds staleness for a write that does not purge.
const state = (nextpressCaches.forms ??= {
  entries: new LRUCache<number, Entry>({ max: 1000, ttl: TTL_MS }),
  inFlight: new Map<number, Promise<StoredForm | undefined>>(),
});

// Concurrent misses share one load. A purge during a load drops it from
// inFlight, so its form, read before the write, is returned but never cached.
export function loadForm(id: number): Promise<StoredForm | undefined> {
  const hit = state.entries.get(id);
  if (hit) return Promise.resolve(hit.form);

  const pending = state.inFlight.get(id);
  if (pending) return pending;

  const load = findForm(id);
  state.inFlight.set(id, load);

  // The callers see a failure through `load`; this chain only settles state.
  load
    .then((form) => {
      if (state.inFlight.get(id) === load) state.entries.set(id, { form });
    })
    .finally(() => {
      if (state.inFlight.get(id) === load) state.inFlight.delete(id);
    })
    .catch(() => undefined);

  return load;
}

// This process only. recordFormInvalidation tells the other instances.
export function purgeForms(ids: number[]): void {
  for (const id of ids) {
    state.entries.delete(id);
    state.inFlight.delete(id);
  }
}

export function purgeAllForms(): void {
  state.entries.clear();
  state.inFlight.clear();
}
