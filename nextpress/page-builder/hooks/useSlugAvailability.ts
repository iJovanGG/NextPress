"use client";

import { useEffect, useRef, useState } from "react";
import { checkSlugAvailability } from "../actions";

export type SlugCheckState =
  | { kind: "idle" }             // empty: nothing to check
  | { kind: "invalid" }          // bad format, never sent
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "taken"; suggestion: string }
  | { kind: "failed" };

const DEBOUNCE_MS = 300;

// Checks a slug as the user types. Responses are matched to their request, so a
// slow early reply cannot overwrite the verdict for what is now in the box.
export function useSlugAvailability(
  slug: string,
  currentSlug: string,
  currentId: number | undefined,
  valid: boolean,
  // Slugs are unique within a type, not globally.
  pageType: string
): SlugCheckState {
  const [state, setState] = useState<SlugCheckState>({ kind: "idle" });
  const latestRequest = useRef(0);

  useEffect(() => {
    const trimmed = slug.trim();

    // Generated from the title on save, so nothing to check.
    if (trimmed === "") {
      latestRequest.current += 1;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the check state when the slug changes.
      setState({ kind: "idle" });
      return;
    }

    if (!valid) {
      latestRequest.current += 1;
      setState({ kind: "invalid" });
      return;
    }

    // This page owns this slug already: free by definition, no round trip.
    if (trimmed === currentSlug) {
      latestRequest.current += 1;
      setState({ kind: "available" });
      return;
    }

    setState({ kind: "checking" });

    const requestId = ++latestRequest.current;
    const timer = setTimeout(() => {
      checkSlugAvailability(trimmed, pageType, currentId)
        .then((result) => {
          if (requestId !== latestRequest.current) return;

          setState(
            result.available
              ? { kind: "available" }
              : { kind: "taken", suggestion: result.resolved }
          );
        })
        .catch(() => {
          if (requestId !== latestRequest.current) return;
          setState({ kind: "failed" });
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [slug, currentSlug, currentId, valid, pageType]);

  return state;
}
