import { use } from "react";
import { getRegisteredElement, waitForElement, type ElementRenderFn } from "NextPress/addon-runtime/componentRegistry";
import { publishHostModules } from "NextPress/bootstraps/publishHostModules";

// Only client modules import this, so on the server it is in the SSR graph: its React is the one whose
// hooks work in a render. Published before any render imports a server build, which may call React at load.
if (typeof window === "undefined") {
  publishHostModules();
}

// On the server it waits for the server build import; in the browser, for the bundle's script.
export function useAddonRender(src: string): ElementRenderFn {
  const registered = getRegisteredElement(src);
  if (registered) return registered;

  const serverLoad = globalThis.__NEXTPRESS_REGISTRIES__?.ssrComponents.load(src);
  if (serverLoad) {
    const serverRender = use(serverLoad);
    if (serverRender) return serverRender;
  }

  // On the server only a failed import gets here: the request waits for a script that never runs there.
  return use(waitForElement(src));
}
