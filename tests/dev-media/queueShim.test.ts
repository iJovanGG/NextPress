import { describe, expect, it, vi } from "vitest";
import { createQueue, type ShimBatch } from "../../scripts/dev-media/queueShim";

function setup(
  maxRetries: number,
  handler: (batch: ShimBatch<string>, attempt: number) => void
) {
  const seen: string[] = [];
  let attempt = 0;
  const log = vi.fn();
  const queue = createQueue<string>({
    name: "test",
    maxRetries,
    retryDelayMs: 0,
    log,
    handler: async (batch) => {
      attempt += 1;
      seen.push(batch.messages[0]!.body);
      handler(batch, attempt);
    },
  });
  return { queue, seen, log };
}

describe("queue shim", () => {
  it("runs the handler once when the message is acknowledged", async () => {
    const { queue, seen } = setup(3, (batch) => batch.messages[0]!.ack());

    await queue.send("a");
    await queue.idle();

    expect(seen).toEqual(["a"]);
  });

  it("runs the handler again after a retry", async () => {
    const { queue, seen } = setup(3, (batch, attempt) => {
      if (attempt < 2) batch.messages[0]!.retry();
      else batch.messages[0]!.ack();
    });

    await queue.send("a");
    await queue.idle();

    expect(seen).toEqual(["a", "a"]);
  });

  it("retries a handler that throws", async () => {
    const { queue, seen } = setup(3, (_batch, attempt) => {
      if (attempt < 2) throw new Error("boom");
    });

    await queue.send("a");
    await queue.idle();

    expect(seen).toEqual(["a", "a"]);
  });

  it("stops after the retry limit and logs the message as dead", async () => {
    const { queue, seen, log } = setup(3, (batch) => batch.messages[0]!.retry());

    await queue.send("a");
    await queue.idle();

    expect(seen).toHaveLength(4);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("dead"));
  });

  it("handles messages one at a time, in order", async () => {
    const { queue, seen } = setup(0, (batch) => batch.messages[0]!.ack());

    await queue.send("a");
    await queue.send("b");
    await queue.idle();

    expect(seen).toEqual(["a", "b"]);
  });
});
