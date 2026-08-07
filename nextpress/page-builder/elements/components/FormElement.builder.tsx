"use client";

import { selectedFormId } from "../form";
import FormElement from "./FormElement";

function Placeholder({ text }: { text: string }) {
  return (
    <div className="rounded border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-500 dark:border-zinc-700">
      {text}
    </div>
  );
}

// The loader gives null for a missing form, and the data is undefined while it loads.
export default function FormElementBuilder({
  initialData,
  settings = {},
  ...rest
}: {
  initialData?: unknown;
  settings?: Record<string, unknown>;
  [prop: string]: unknown;
}) {
  if (selectedFormId(settings) === undefined) return <Placeholder text="Select a form" />;
  if (initialData === null) return <Placeholder text="This form no longer exists" />;
  if (initialData === undefined) return <Placeholder text="Loading the form" />;

  // The values start from the defaults once, so a fresh form or fresh data needs a fresh element.
  return <FormElement key={JSON.stringify(initialData)} initialData={initialData} settings={settings} {...rest} inert />;
}
