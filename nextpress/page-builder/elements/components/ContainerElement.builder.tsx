import { createElement, type ReactNode } from "react";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { useShellBehavior, type ShellBehavior } from "../../hooks/useShellBehavior";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { containerClasses, containerLink, containerTag } from "../container";

// Dropping is handled by the ChildrenWrapper PageManager puts around `children`.
export default function ContainerElementBuilder({
  children,
  settings = {},
  ...shell
}: {
  children?: ReactNode;
  settings?: SettingsValues;
} & ShellBehavior) {
  const { rootProps, chrome, selected } = useShellBehavior(shell);
  const tag = containerTag(settings);
  const { root, inner } = containerClasses(settings);

  return createElement(
    tag,
    {
      "data-element": coreElementId("container"),
      ...rootProps,
      ...containerLink(settings),
      // Stops the browser's own drag of the link.
      draggable: tag === "a" ? false : undefined,
      className: `${rootProps.className ?? ""} relative rounded border ${root} ${
        selected
          ? "border-brand-500"
          : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700"
      }`,
    },
    chrome,
    inner ? <div className={inner}>{children}</div> : children
  );
}
