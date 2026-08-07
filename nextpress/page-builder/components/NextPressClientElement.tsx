"use client";

import { Suspense, createElement, type ReactNode } from "react";
import type { ElementRenderFn } from "NextPress/addon-runtime/componentRegistry";
import { useAddonRender } from "NextPress/addon-runtime/useAddonRender";

type Props = {
  // The element's bundle URL, the key both registries use.
  src: string;
  props?: Record<string, unknown>;
  children?: ReactNode;
};

// createElement, not JSX: these render functions are looked up from the plugin
// registry, and assigning one to a capitalised local reads to the lint rule as
// defining a component during render.
function render(fn: ElementRenderFn, { props, children }: Props): ReactNode {
  return createElement(fn, props, children);
}

function ResolvedElement(props: Props) {
  return render(useAddonRender(props.src), props);
}

// The boundary is unconditional: React matches tree structure during hydration,
// so a Suspense that appears only on the client is itself a mismatch. Rendering
// it on both passes puts the dehydrated markers in the HTML, which is what lets
// a late suspend keep the server markup instead of destroying it.
//
// Without a bundle there is nothing that could ever register, so nothing renders.
export default function NextPressClientElement(props: Props) {
  const { src, children } = props;
  if (!src) return null;

  return (
    <Suspense>
      <ResolvedElement src={src} props={props.props}>
        {children}
      </ResolvedElement>
    </Suspense>
  );
}
