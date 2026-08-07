"use client";

import { useActionState, useState, useTransition } from "react";
import AdminButton from "NextPress/cpanel-components/AdminButton";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import type { ControlConfig } from "NextPress/components/input-controls/types";
import type { OptionField, SaveOptionsAction, SaveOptionsState } from "./types";

export default function OptionsForm({
  fields,
  action,
  hiddenFields,
}: {
  fields: OptionField[];
  action: SaveOptionsAction;
  hiddenFields?: Record<string, string>;
}) {
  const [state, formAction] = useActionState<SaveOptionsState, FormData>(
    action,
    {},
  );
  const [pending, startTransition] = useTransition();

  // Seeded once: a revalidation after save sends back what was just typed.
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(fields.map((field) => [field.name, field.value]))
  );
  // Gates the button until something changes.
  const [dirty, setDirty] = useState(false);

  // The controls post their own values under their names. Not the `action`
  // prop: React resets the form after it, and a select that started empty
  // falls back to its empty choice.
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="flex flex-col gap-6"
    >
      {Object.entries(hiddenFields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      {fields.map((field) => {
        // The stored `value` stays in the rest; the config below overrides it.
        const { label, description, inline, after, ...declaration } = field;
        const id = field.id ?? `option-${field.name}`;

        // The declaration's own type decides the value type; the form holds
        // values as unknown, so the config is built once here.
        const config = {
          ...declaration,
          id,
          value: values[field.name],
          onChange: (next: unknown) => {
            setValues((current) => ({ ...current, [field.name]: next }));
            setDirty(true);
          },
        } as ControlConfig;

        const control = <ControlInput {...config} />;

        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            {inline ? (
              <div className="flex items-center gap-2">
                {control}
                <label htmlFor={id} className="text-sm font-medium text-gray-700 dark:text-gray-400">
                  {label}
                </label>
              </div>
            ) : (
              <>
                <label htmlFor={id} className="text-sm font-medium text-gray-700 dark:text-gray-400">
                  {label}
                </label>
                {control}
              </>
            )}

            {(description || after) && (
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                {description && (
                  <span
                    className="[&_a]:text-brand-500 [&_a]:underline dark:[&_a]:text-brand-400"
                    // Developer-authored markup by contract -- see
                    // OptionFieldDeclaration.
                    dangerouslySetInnerHTML={{ __html: description }}
                  />
                )}
                {after}
              </div>
            )}
          </div>
        );
      })}

      <div className="flex items-center gap-3">
        <AdminButton type="submit" variant="primary" disabled={pending || !dirty}>
          {pending ? "Saving..." : "Save"}
        </AdminButton>
        {(state.message || state.error) && (
          <span
            className={
              state.error
                ? "text-sm text-error-600 dark:text-error-400"
                : "text-sm text-gray-500 dark:text-gray-400"
            }
          >
            {state.error ?? state.message}
          </span>
        )}
      </div>
    </form>
  );
}
