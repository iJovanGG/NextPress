"use client";

import { Suspense, createElement } from "react";
import { useAddonRender } from "NextPress/addon-runtime/useAddonRender";
import AddonStylesheet from "./AddonStylesheet";

export interface ClientSlotProps {
  // The child's bundle URL, the key both registries use. Resolved by
  // clientSlotRef in the RSC graph, where the registries live.
  src: string;
  stylesheet?: string;
  props?: Record<string, unknown>;
}

function Resolved({ src, props }: Pick<ClientSlotProps, "src" | "props">) {
  return createElement(useAddonRender(src), props ?? {});
}

// The client boundary a compiled plugin bundle cannot create for itself:
// esbuild strips "use client" while bundling, and a boundary only exists where
// the bundler compiling the app sees the directive at a module edge. A plugin's
// server bundle is loaded by a raw import() Turbopack never compiles, so it
// cannot import this file and get one -- the host publishes the reference on a
// global instead (see slotBootstrap.ts).
//
// Suspense is unconditional: one appearing only on the client is itself a
// hydration mismatch.
export default function ClientSlot({ src, stylesheet, props }: ClientSlotProps) {
  // The child's bundle is requested here rather than up front by the page: only
  // at this point is it known which children actually render, so a page ships
  // the one script it needs instead of every registered element's.
  //
  // React hoists <script async src> into <head> and de-duplicates by src, so
  // repeated slots for one component still yield a single tag.
  return (
    <>
      {stylesheet && <AddonStylesheet href={stylesheet} />}
      <script src={src} async />
      <Suspense fallback={<span data-slot-loading={src} />}>
        <Resolved src={src} props={props} />
      </Suspense>
    </>
  );
}
