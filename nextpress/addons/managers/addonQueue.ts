// One in-process queue for every plugin mutation, whatever addon it names.
// Not per-name: an operation checks for conflicts, awaits migrations and role
// persistence, then acts on that verdict, so two addons running at once can
// both pass a check only one should. Serializing costs nothing -- these are
// rare and human-triggered.
//
// On globalThis because a module-level binding is per module graph, and a tail
// left in one graph strands every later caller served by another.
declare global {
  var __NEXTPRESS_QUEUES__: { addons?: { tail: Promise<unknown> | undefined } } | undefined;
}

const queue = ((globalThis.__NEXTPRESS_QUEUES__ ??= {}).addons ??= { tail: undefined });

export function withAddonLock<T>(operation: () => Promise<T>): Promise<T> {
  const tail = queue.tail;
  // An idle queue runs now rather than a microtask later, so a caller that
  // inspects the queue right after calling sees the operation already started.
  const started = tail ? tail.then(operation, operation) : operation();

  // Never rejects, so one failed operation cannot reject the next one's wait.
  const settled = started.catch(() => undefined).finally(() => {
    // Only if no later call has already queued behind this one.
    if (queue.tail === settled) queue.tail = undefined;
  });
  queue.tail = settled;

  return started;
}
