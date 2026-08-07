import type { ReactNode } from "react";
import { withoutQuery } from "NextPress/helpers/url";
import { publishHostModules } from "NextPress/bootstraps/publishHostModules";

export type ElementRenderFn = (props: Record<string, unknown>) => ReactNode;
type ElementFactory = () => ElementRenderFn;

interface PendingEntry {
  promise: Promise<ElementRenderFn>;
  resolve: (fn: ElementRenderFn) => void;
}

function getDictionary(): Record<string, ElementRenderFn> {
  if (!globalThis.__NEXTPRESS_ELEMENTS__) {
    globalThis.__NEXTPRESS_ELEMENTS__ = {};
  }
  return globalThis.__NEXTPRESS_ELEMENTS__;
}

// On globalThis for the same reason the dictionary is: this module can be
// evaluated more than once (separate Turbopack and Node module caches), and a
// module-local cache would hand out a different promise per evaluation for the
// same name -- exactly the identity churn the cache exists to prevent.
function getPending(): Record<string, PendingEntry> {
  if (!globalThis.__NEXTPRESS_PENDING_ELEMENTS__) {
    globalThis.__NEXTPRESS_PENDING_ELEMENTS__ = {};
  }
  return globalThis.__NEXTPRESS_PENDING_ELEMENTS__;
}

// Keyed by the bundle's URL path ("/plugin/blog/components/CommentList.mjs"):
// each bundle registers under its own script's URL, so it carries no name.
// A lookup may pass the versioned URL of the <script> tag.
export function registerElement(url: string, renderFn: ElementRenderFn) {
  const key = withoutQuery(url);
  getDictionary()[key] = renderFn;
  // Entry is kept, not deleted: waitForElement must keep returning this same
  // already-resolved promise so React's use() sees a stable identity.
  getPending()[key]?.resolve(renderFn);
}

// One addon that throws at load must not stop this module, which every addon render needs.
function handlePush(entry: [string, ElementFactory]) {
  const [url, factory] = entry;
  try {
    registerElement(url, factory());
  } catch (error) {
    console.error(`[nextpress] the bundle ${url} failed to load:`, error);
  }
}

// A factory runs the bundle's module code, which may call React or next/* at load.
if (typeof window !== "undefined") publishHostModules();

// Turbopack-style array-then-swap: any plugin script that loads before this
// module can still safely queue itself via `(globalThis.__NEXTPRESS__ ||= []).push([url, factory])`
// (plain array, .push always exists). Once this module runs, it drains whatever
// queued up, then replaces the array with a live handler so later pushes are
// processed immediately instead of just accumulating.
const queued = globalThis.__NEXTPRESS__;
globalThis.__NEXTPRESS__ = { push: handlePush };
if (Array.isArray(queued)) {
  queued.forEach(handlePush);
}

export function getRegisteredElement(url: string): ElementRenderFn | undefined {
  return getDictionary()[withoutQuery(url)];
}

// Stable per URL: repeated calls return one promise object, so a caller may
// suspend on it (React use()) without re-suspending on a fresh promise forever.
export function waitForElement(url: string): Promise<ElementRenderFn> {
  const key = withoutQuery(url);
  const pending = getPending();

  if (!pending[key]) {
    let resolve!: (fn: ElementRenderFn) => void;
    const promise = new Promise<ElementRenderFn>((res) => {
      resolve = res;
    });
    pending[key] = { promise, resolve };

    // Registered before anyone waited -- settle immediately.
    const existing = getDictionary()[key];
    if (existing) resolve(existing);
  }

  return pending[key].promise;
}
