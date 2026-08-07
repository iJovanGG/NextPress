import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { svgLink, svgMarkup } from "../code";

// No hooks and no builder twin: documentContext decides what an empty element
// shows, like the Image element.
export default function SvgElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const markup = svgMarkup(settings);

  if (markup === null) {
    if (documentContext !== "builder") return null;
    return (
      <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
        Add SVG code
      </div>
    );
  }

  const link = svgLink(settings);
  // The link or the svg box takes the width, and the host box aligns it.
  const box = "np-core-svg__box block max-w-full";
  const svg = (
    <div
      className={`np-core-svg__svg [&>svg]:block [&>svg]:h-auto [&>svg]:w-full ${link ? "" : box}`}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );

  return (
    <div className="np-core-svg__align flex">
      {link ? (
        <a className={`np-core-svg__link ${box}`} {...link}>
          {svg}
        </a>
      ) : (
        svg
      )}
    </div>
  );
}
