import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { useShellBehavior, type ShellBehavior } from "../../hooks/useShellBehavior";

// Its own shell, so no box sits between the spacer and its parent's layout.
export default function SpacerElementBuilder(shell: ShellBehavior & { [prop: string]: unknown }) {
  const { rootProps, chrome, selected } = useShellBehavior(shell);

  return (
    <div
      data-element={coreElementId("spacer")}
      {...rootProps}
      className={`${rootProps.className ?? ""} relative min-w-0 rounded border ${
        selected ? "border-brand-500" : "border-transparent hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      {chrome}
    </div>
  );
}
