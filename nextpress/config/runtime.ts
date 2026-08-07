// Whether more than one process serves this install. Anything that keeps state
// in a single process -- an LRU, a cache, a waiter -- is only correct when this
// is false, and has to reach across instances when it is true.
//
// Opt-in rather than detected: the cost is paid per feature (a held connection,
// an extra round trip), and an install running one instance should not pay it.
export function isMultiInstance(): boolean {
  return process.env.NEXTPRESS_MULTI_INSTANCE === "1";
}
