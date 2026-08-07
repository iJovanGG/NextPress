"use client";

import { useLayoutEffect } from "react";
import type { HeadLocation } from "NextPress/head/headEntries";

// How many scopes are on the page now.
let mountedScopes = 0;

function registryLinks(): HTMLLinkElement[] {
  return [...document.querySelectorAll<HTMLLinkElement>("link[data-nextpress-stylesheet]")];
}

// A write to disabled, also with the same value, makes the browser load the
// stylesheet again, which shows the page without it for a moment.
function setDisabled(link: HTMLLinkElement, disabled: boolean) {
  if (link.disabled !== disabled) link.disabled = disabled;
}

// Turns on the registry stylesheets of this area's location and turns off the
// others, which a client navigation from another area leaves in <head>. No
// location turns them all off. Before paint, so nothing flashes.
export function RegistryStylesheetScope({ location }: { location?: HeadLocation }) {
  useLayoutEffect(() => {
    mountedScopes += 1;
    for (const link of registryLinks()) {
      setDisabled(link, link.dataset.nextpressLocation !== location);
    }

    // The next page of the same area mounts its scope in the same commit, so by
    // the time this runs a scope is mounted and the links stay on. An area
    // without a scope gets none of them.
    return () => {
      mountedScopes -= 1;
      queueMicrotask(() => {
        if (mountedScopes > 0) return;
        for (const link of registryLinks()) setDisabled(link, true);
      });
    };
  }, [location]);

  return null;
}
