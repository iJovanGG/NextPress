"use client";

import { useActionState, useState, useTransition } from "react";
import AdminButton from "NextPress/cpanel-components/AdminButton";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import type { SaveOptionsAction, SaveOptionsState } from "NextPress/cpanel-components/options/types";
import type { AddonColorGroup } from "NextPress/theme-variables/addonColorRegistry";
import {
  COLOR_FIELDS,
  EXCLUDED_TYPOGRAPHY,
  KEPT_COLORS_FIELD,
  TYPOGRAPHY_ELEMENTS,
  colorFieldName,
  typographyDarkFieldName,
  typographyFieldName,
  type ElementTypography,
  type ThemeVariables,
} from "NextPress/theme-variables/variableFields";

type Tab = "colors" | "typography";

const TABS: { id: Tab; label: string }[] = [
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
];

const LABEL = "text-sm font-medium text-gray-700 dark:text-gray-400";

function ColorField({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label: string;
  value: string | undefined;
  onChange: (name: string, value: string | undefined) => void;
}) {
  const id = `variable-color-${name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <ControlInput
            type="color"
            alpha
            id={id}
            name={colorFieldName(name)}
            value={value || undefined}
            onChange={(color) => onChange(name, color)}
          />
        </div>
        <AdminButton type="button" variant="secondary" size="sm" onClick={() => onChange(name, undefined)}>
          Clear
        </AdminButton>
      </div>
    </div>
  );
}

export default function VariablesForm({
  initial,
  addonColors,
  action,
}: {
  initial: ThemeVariables;
  addonColors: AddonColorGroup[];
  action: SaveOptionsAction;
}) {
  const [state, formAction] = useActionState<SaveOptionsState, FormData>(action, {});
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>("colors");
  const [colors, setColors] = useState(initial.colors);
  const [typography, setTypography] = useState(initial.typography);

  function setColor(name: string, value: string | undefined) {
    setColors((current) => ({ ...current, [name]: value ?? "" }));
  }

  function setElement(key: string, value: ElementTypography) {
    setTypography((current) => ({ ...current, [key]: value }));
  }

  // A stored color with no field belongs to an inactive addon. The form posts it again, so a save keeps it.
  const addonFields = addonColors.flatMap((group) => group.colors);
  const fieldNames = new Set<string>([...COLOR_FIELDS, ...addonFields].map(({ name }) => name));
  const keptColors = Object.entries(initial.colors).filter(([name]) => !fieldNames.has(name));

  // Both tabs stay in the form, so one Save posts both.
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="flex flex-col gap-6"
    >
      <div role="tablist" className="flex gap-2 border-b border-gray-200 dark:border-gray-800">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              tab === id
                ? "border-brand-500 text-brand-500"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {keptColors.map(([name, value]) => (
        <span key={name} hidden>
          <input type="hidden" name={colorFieldName(name)} value={value} />
          <input type="hidden" name={KEPT_COLORS_FIELD} value={name} />
        </span>
      ))}

      <div hidden={tab !== "colors"} className="flex flex-col gap-8">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {COLOR_FIELDS.map(({ name, label }) => (
            <ColorField key={name} name={name} label={label} value={colors[name]} onChange={setColor} />
          ))}
        </div>

        {addonColors.length > 0 && (
          <section className="flex flex-col gap-5">
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">Colors from Addons</h2>
            {addonColors.map((group) => (
              <div key={group.owner} className="flex flex-col gap-3">
                <h3 className="text-xs font-medium uppercase text-gray-500 dark:text-gray-400">{group.label}</h3>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {group.colors.map(({ name, label }) => (
                    <ColorField
                      key={name}
                      name={name}
                      label={label}
                      value={colors[name]}
                      onChange={setColor}
                    />
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      <div hidden={tab !== "typography"} className="flex flex-col gap-6">
        {TYPOGRAPHY_ELEMENTS.map(({ key, label }) => {
          const { colorDark, ...value } = typography[key] ?? {};
          const hasValue = Object.keys(value).length > 0;
          return (
            <div key={key} className="flex flex-col gap-2 border-b border-gray-100 pb-6 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <span className={LABEL}>{label}</span>
                <AdminButton type="button" variant="secondary" size="sm" onClick={() => setElement(key, {})}>
                  Clear
                </AdminButton>
              </div>
              <ControlInput
                type="typography"
                exclude={EXCLUDED_TYPOGRAPHY}
                name={typographyFieldName(key)}
                value={hasValue ? value : undefined}
                onChange={(typographyValue) => setElement(key, { ...typographyValue, colorDark })}
              />
              <label htmlFor={`variable-dark-${key}`} className="text-xs text-gray-500 dark:text-gray-400">
                Dark color
              </label>
              <ControlInput
                type="color"
                alpha
                id={`variable-dark-${key}`}
                name={typographyDarkFieldName(key)}
                value={colorDark || undefined}
                onChange={(darkColor) => setElement(key, { ...value, colorDark: darkColor })}
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3">
        <AdminButton type="submit" variant="primary" disabled={pending}>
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
