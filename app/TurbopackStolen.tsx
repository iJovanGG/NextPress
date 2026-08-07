"use client";

import { useEffect, useState, type ComponentType } from "react";

const NORMAL_BUTTON_ID = "[project]/app/NormalButton.tsx [app-client] (ecmascript)";

// A fresh id per attempt: instantiateModule short-circuits if the id is already
// in the instantiated-modules cache, so reusing one id means a second attempt
// (React Strict Mode double-invokes effects) silently never runs its factory.
let stealCounter = 0;

type TurbopackApi = {
  r: (id: string) => Record<string, unknown>;
  M: Map<string, unknown>;
  c: Record<string, unknown>;
};

function stealTurbopackApi(): Promise<TurbopackApi> {
  return new Promise((resolve, reject) => {
    // The runtime chunk replaces globalThis.TURBOPACK (a plain array while
    // chunks are still queueing) with { push: registerChunk }. Until that swap
    // happens, pushing a manifest entry just appends to an array and nothing
    // runs -- so wait for the object form.
    const deadline = Date.now() + 10000;

    const attempt = () => {
      const queue = globalThis.TURBOPACK as
        | { push: (entry: unknown) => void }
        | unknown[]
        | undefined;

      if (!queue || Array.isArray(queue)) {
        if (Date.now() > deadline) {
          reject(
            new Error(
              `Turbopack runtime never installed its push handler (saw: ${
                queue === undefined ? "undefined" : Array.isArray(queue) ? "array" : typeof queue
              })`
            )
          );
          return;
        }
        setTimeout(attempt, 50);
        return;
      }
      console.log("[steal] TURBOPACK is object, pushing...");

      const stolenId = `__nextpress_steal_${stealCounter++}__`;

      // The first element must be a chunk path (string) or a <script> element --
      // the runtime derives a chunk identity from it and throws on undefined.
      const fakeChunkPath = `static/chunks/${stolenId}.js`;

      // 1. Register a factory under an id nothing else uses. registerChunk
      //    stores it in the module map but does not run it.
      queue.push([fakeChunkPath, stolenId, (t: TurbopackApi) => resolve(t)]);

      // 2. Push the 2-element manifest form. registerChunk sees runtimeModuleIds
      //    and instantiates each -- building a fresh `t` and invoking our
      //    factory with it.
      queue.push([fakeChunkPath, { otherChunks: [], runtimeModuleIds: [stolenId] }]);
    };

    attempt();
  });
}

export default function TurbopackStolen() {
  const [Component, setComponent] = useState<ComponentType<{ label: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    stealTurbopackApi()
      .then((t) => {
        if (cancelled) return;
        console.log("[steal] got t, module map size:", t.M.size);
        console.log("[steal] NormalButton in map:", t.M.has(NORMAL_BUTTON_ID));

        const mod = t.r(NORMAL_BUTTON_ID);
        console.log("[steal] module exports:", Object.keys(mod));
        setComponent(() => mod.default as ComponentType<{ label: string }>);
      })
      .catch((e) => {
        if (cancelled) return;
        console.error("[steal] failed:", e);
        setError(String(e));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <div style={{ color: "red" }}>steal failed: {error}</div>;
  if (!Component) return <div>stealing NormalButton from Turbopack...</div>;

  return <Component label="STOLEN from Turbopack, clicked" />;
}
