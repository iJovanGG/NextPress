"use client";

import { useEffect } from "react";
import * as NextNavigation from "next/navigation";
import { publishHostModules } from "./publishHostModules";

// Assigned at module scope, not during render: a plugin script may execute
// before React commits, and a second copy has its own dispatcher and context.
publishHostModules();

// An addon's browser bundle is not built by Next, so it cannot read the env.
globalThis.__NEXTPRESS_MEDIA_BASE_URL__ = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;

export default function Bootstrapper() {
  const router = NextNavigation.useRouter();
  useEffect(() => {
    globalThis.__NEXTPRESS_ROUTER__ = router;
  }, [router]);

  return null;
}
