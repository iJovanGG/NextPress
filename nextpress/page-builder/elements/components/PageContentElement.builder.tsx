import type { ReactNode } from "react";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { useShellBehavior, type ShellBehavior } from "../../hooks/useShellBehavior";

// Structural so nothing sits between the region and the content it holds. Locked
// (no handlers) it is a labelled frame the author can only drop into.
export default function PageContentElementBuilder({
  children,
  settings = {},
  ...shell
}: {
  children?: ReactNode;
  settings?: SettingsValues;
} & ShellBehavior) {
  const name = (settings.name as string | undefined) ?? "";
  const { rootProps, chrome, selected } = useShellBehavior(shell);

  return (
    <div
      data-element="page-content"
      data-region={name || undefined}
      {...rootProps}
      className={`${rootProps.className ?? ""} np-region relative w-full rounded border border-solid ${
        selected
          ? "border-brand-500"
          : "border-gray-300 hover:border-gray-400 dark:border-gray-700 dark:hover:border-gray-600"
      }`}
    >
      {chrome}
      <span className="pointer-events-none absolute -top-2 left-2 rounded bg-emerald-500 px-1.5 text-[10px] font-medium leading-4 text-white">
        {name || "unnamed region"}
      </span>
      {children}
    </div>
  );
}
