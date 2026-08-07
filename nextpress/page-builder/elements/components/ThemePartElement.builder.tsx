"use client";

import ThemePartElement from "./ThemePartElement";

// A labelled box while the part's data loads, or when the theme has no part,
// so the node can still be selected.
export default function ThemePartElementBuilder({
  label,
  initialData,
  ...rest
}: {
  label: string;
  initialData?: unknown;
  [prop: string]: unknown;
}) {
  if (!initialData) {
    return (
      <div className="rounded border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-500 dark:border-zinc-700">
        {label}
      </div>
    );
  }

  return <ThemePartElement initialData={initialData} {...rest} />;
}
