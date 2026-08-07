import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { linkAttributes } from "../container";
import type { IconData } from "../iconData";

// The SVG code comes from the server (see iconData), so this component has no icon library.
// documentContext decides what an empty element shows, like the SVG element.
export default function IconElement({
  settings = {},
  initialData,
  documentContext,
}: {
  settings?: Record<string, unknown>;
  initialData?: unknown;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const svg = (initialData as IconData | null | undefined)?.svg ?? "";

  if (svg === "") {
    if (documentContext !== "builder") return null;
    return (
      <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
        Select an icon
      </div>
    );
  }

  // A decorative picture: the element has no title for a screen reader.
  const icon = <div aria-hidden="true" className="np-core-icon__svg flex max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
  const link = linkAttributes(settings);

  return (
    <div className="np-core-icon__align flex">
      {link.href ? (
        <a className="np-core-icon__link max-w-full" {...link}>
          {icon}
        </a>
      ) : (
        icon
      )}
    </div>
  );
}
