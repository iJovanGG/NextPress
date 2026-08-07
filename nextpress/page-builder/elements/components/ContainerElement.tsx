import { createElement, type ReactNode } from "react";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { containerClasses, containerLink, containerTag } from "../container";

// Server component by design: no hooks, no "use client".
export default function ContainerElement({
  children,
  className,
  attributes,
  backgroundVideo,
  settings = {},
}: {
  children?: ReactNode;
  className?: string;
  // The author's CSS ID and custom attributes.
  attributes?: Record<string, string | true>;
  backgroundVideo?: ReactNode;
  settings?: SettingsValues;
}) {
  const { root, inner } = containerClasses(settings);

  return createElement(
    containerTag(settings),
    {
      ...attributes,
      ...containerLink(settings),
      className: [className, root].filter(Boolean).join(" "),
    },
    backgroundVideo,
    inner ? <div className={inner}>{children}</div> : children
  );
}
