import { Fragment } from "react";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { numberIn } from "../media";
import type { CodeData } from "../codeHighlight";

// The lines come colored from the server (see codeHighlight), so this component has no highlighter.
export default function CodeElement({
  settings = {},
  initialData,
  documentContext,
}: {
  settings?: Record<string, unknown>;
  initialData?: unknown;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const data = initialData as CodeData | null | undefined;
  const code = typeof settings.code === "string" ? settings.code : "";

  if (!code.trim()) {
    if (documentContext !== "builder") return null;
    return (
      <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
        Add code
      </div>
    );
  }

  const lines = data?.lines ?? [];
  const numbered = settings.lineNumbers !== false;
  const first = Math.round(numberIn(settings.startLine, 1, 100000, 1));

  // A grid, so the number column is as wide as the widest number.
  return (
    <pre className="np-core-code overflow-x-auto rounded-lg border border-border bg-card p-4 font-mono text-sm leading-6 dark:border-border-dark dark:bg-card-dark">
      <code className={`grid w-max min-w-full ${numbered ? "grid-cols-[auto_1fr]" : "grid-cols-1"}`}>
        {lines.map((line, index) => (
          <Fragment key={index}>
            {numbered && (
              <span aria-hidden="true" className="np-core-code__number pr-4 text-right opacity-50 select-none">
                {first + index}
              </span>
            )}
            <span className="np-core-code__line whitespace-pre" dangerouslySetInnerHTML={{ __html: line || " " }} />
          </Fragment>
        ))}
      </code>
    </pre>
  );
}
