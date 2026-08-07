import { LRUCache } from "lru-cache";
import { listMenuItems } from "NextPress/db/queries/menus";
import { buildMenuTree, type MenuTree } from "./buildMenuTree";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

const TTL_MS = 30_000;

export interface MenuCacheState {
  trees: LRUCache<string, MenuTree>;
  inFlight: Map<string, Promise<MenuTree>>;
}

// The TTL bounds staleness for a write that does not purge.
const state = (nextpressCaches.menus ??= {
  trees: new LRUCache<string, MenuTree>({ max: 1000, ttl: TTL_MS }),
  inFlight: new Map<string, Promise<MenuTree>>(),
});

// Concurrent misses share one load. A purge during a load drops it from
// inFlight, so its items, read before the write, are returned but never cached.
export function loadMenuTree(menuName: string): Promise<MenuTree> {
  const hit = state.trees.get(menuName);
  if (hit) return Promise.resolve(hit);

  const pending = state.inFlight.get(menuName);
  if (pending) return pending;

  const load = listMenuItems(menuName).then(buildMenuTree);
  state.inFlight.set(menuName, load);

  // The callers see a failure through `load`; this chain only settles state.
  load
    .then((tree) => {
      if (state.inFlight.get(menuName) === load) state.trees.set(menuName, tree);
    })
    .finally(() => {
      if (state.inFlight.get(menuName) === load) state.inFlight.delete(menuName);
    })
    .catch(() => undefined);

  return load;
}

// This process only. recordMenuInvalidation tells the other instances.
export function purgeMenus(menuNames: string[]): void {
  for (const menuName of menuNames) {
    state.trees.delete(menuName);
    state.inFlight.delete(menuName);
  }
}

// For a change of target type status, which can alter a link in any menu.
export function purgeAllMenus(): void {
  state.trees.clear();
  state.inFlight.clear();
}
