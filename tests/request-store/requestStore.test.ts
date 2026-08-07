import { describe, expect, test } from "vitest";
import {
  getRequestContext,
  runWithRequest,
  type PageRequestContext,
  type RequestContext,
} from "NextPress/request-store/requestStore";

function context(requestId: string, userId?: string): RequestContext {
  return {
    requestId,
    user: userId ? { userId, role: "admin", caps: new Set(["edit_pages"]) } : undefined,
    data: {},
  };
}

describe("scope", () => {
  test("the context is visible inside the scope", () => {
    runWithRequest(context("a", "alice"), () => {
      expect(getRequestContext()?.requestId).toBe("a");
      expect(getRequestContext()?.user?.userId).toBe("alice");
    });
  });

  test("undefined again after the scope closes", () => {
    runWithRequest(context("a"), () => undefined);
    expect(getRequestContext()).toBeUndefined();
  });

  test("survives an await", async () => {
    await runWithRequest(context("a"), async () => {
      await Promise.resolve();
      expect(getRequestContext()?.requestId).toBe("a");
    });
  });

  test("the inner scope wins and the outer is restored", () => {
    runWithRequest(context("outer"), () => {
      runWithRequest(context("inner"), () => {
        expect(getRequestContext()?.requestId).toBe("inner");
      });
      expect(getRequestContext()?.requestId).toBe("outer");
    });
  });

  test("data is mutable through the read handle", () => {
    runWithRequest(context("a"), () => {
      getRequestContext()!.data["blog:seen"] = true;
      expect(getRequestContext()?.data["blog:seen"]).toBe(true);
    });
  });
});

describe("isolation", () => {
  // The regression test for the measured cross-request leak: holding the
  // context value on globalThis let two of three concurrent requests read
  // another user's identity, and every single-user test still passed.
  test("concurrent scopes never see each other's user", async () => {
    const seen = await Promise.all(
      ["alice", "bob", "carol"].map((userId, index) =>
        runWithRequest(context(userId, userId), async () => {
          // Staggered so the scopes genuinely interleave rather than running
          // to completion one at a time.
          await new Promise((resolve) => setTimeout(resolve, 10 - index * 5));
          const mid = getRequestContext()?.user?.userId;
          await Promise.resolve();
          return [mid, getRequestContext()?.user?.userId];
        })
      )
    );

    expect(seen).toEqual([
      ["alice", "alice"],
      ["bob", "bob"],
      ["carol", "carol"],
    ]);
  });
});

describe("renderNode's shape", () => {
  // renderPage recurses and fans out with Promise.all, and loadInitialData
  // reaches the loader through a dynamic import(). One wrap at the route has to
  // cover every leaf however deep.
  test("reaches every leaf of a recursive Promise.all fan-out", async () => {
    async function branch(depth: number): Promise<string[]> {
      if (depth === 0) {
        const { readRequestId } = await import("./dynamicLeaf");
        return [(await readRequestId()) ?? "missing"];
      }

      const below = await Promise.all([branch(depth - 1), branch(depth - 1)]);
      return below.flat();
    }

    const leaves = await runWithRequest(context("deep"), () => branch(3));

    expect(leaves).toHaveLength(8);
    expect(leaves.every((id) => id === "deep")).toBe(true);
  });
});

describe("the generic", () => {
  // An unchecked cast by design: it asks for what the entry point opened, and
  // nothing verifies the claim.
  test("asking for a page context outside one leaves page undefined", () => {
    runWithRequest(context("a"), () => {
      const asPage = getRequestContext<PageRequestContext>();
      expect(asPage?.page).toBeUndefined();
    });
  });
});
