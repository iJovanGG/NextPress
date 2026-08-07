import { describe, expect, test } from "vitest";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("withAddonLock", () => {
  test("runs one operation at a time", async () => {
    const first = deferred<string>();
    const order: string[] = [];

    const a = withAddonLock(async () => {
      order.push("a:start");
      const value = await first.promise;
      order.push("a:end");
      return value;
    });

    const b = withAddonLock(async () => {
      order.push("b:start");
      return "b";
    });

    expect(order).toEqual(["a:start"]);

    first.resolve("a");
    await expect(a).resolves.toBe("a");
    await expect(b).resolves.toBe("b");
    expect(order).toEqual(["a:start", "a:end", "b:start"]);
  });

  // The old single-flight handed the running promise back, so a second caller
  // received the first operation's result whatever it had asked for.
  test("each caller gets its own operation's result", async () => {
    const [a, b] = await Promise.all([
      withAddonLock(async () => "deactivate"),
      withAddonLock(async () => "activate"),
    ]);

    expect(a).toBe("deactivate");
    expect(b).toBe("activate");
  });

  // The bug: a rejected operation left its entry behind, and every later caller
  // was handed that dead promise instead of running.
  test("a failed operation does not strand the next caller", async () => {
    await expect(
      withAddonLock(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    await expect(withAddonLock(async () => "ok")).resolves.toBe("ok");
  });

  test("survives a rejection that no one awaits", async () => {
    const abandoned = withAddonLock(async () => {
      throw new Error("unawaited");
    });
    abandoned.catch(() => undefined);

    await expect(withAddonLock(async () => "ok")).resolves.toBe("ok");
  });
});
