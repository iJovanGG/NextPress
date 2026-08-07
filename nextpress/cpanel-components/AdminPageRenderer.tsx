"use client";

import { Suspense, createElement } from "react";
import { useAddonRender } from "NextPress/addon-runtime/useAddonRender";
import type { AdminPageProps } from "NextPress/admin-addon-pages/types/adminPages";

interface Props extends AdminPageProps {
  // The page's bundle URL, the key both registries use.
  src: string;
}

function ResolvedPage({ src, ...pageProps }: Props) {
  return createElement(
    useAddonRender(src) as never,
    pageProps as unknown as Record<string, unknown>
  );
}

// Renders an addon admin page. Unconditional boundary: a Suspense appearing only
// on the client is itself a hydration mismatch.
export default function AdminPageRenderer(props: Props) {
  return (
    <Suspense>
      <ResolvedPage {...props} />
    </Suspense>
  );
}
