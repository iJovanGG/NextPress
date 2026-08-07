"use client";

import AdminCard from "NextPress/cpanel-components/AdminCard";
import SettingControl from "NextPress/page-builder/components/SettingControl";
import { dependencyValuesFor, evaluateCondition } from "NextPress/page-builder/element-settings/settings";
import type { SettingOption } from "NextPress/page-builder/element-settings/settingsTypes";
import type { TermOptionDeclaration, TermOptionValues } from "NextPress/registries/types/taxonomies";
import { optionBoxes } from "NextPress/taxonomies/optionBoxes";

// The declared options of a term or a taxonomy, one box for each category. An option
// its condition hides is not shown.
export default function OptionBoxes({
  fields,
  values,
  loadChoices,
  onChange,
}: {
  fields: TermOptionDeclaration[];
  // The stored values over the defaults.
  values: TermOptionValues;
  loadChoices: (field: TermOptionDeclaration, args: Record<string, unknown>) => Promise<SettingOption[]>;
  onChange: (key: string, value: unknown) => void;
}) {
  const shownFields = fields.filter((field) => evaluateCondition(field.condition, values));

  function optionField(field: TermOptionDeclaration) {
    return (
      <div key={field.key} className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">{field.label ?? field.key}</span>
        <SettingControl
          field={field}
          value={values[field.key]}
          dependencyValues={dependencyValuesFor(field, values)}
          loadOptions={(args) => loadChoices(field, args)}
          // Null, not undefined: a save skips an undefined value, so a cleared
          // field would keep its stored one.
          onChange={(value) => onChange(field.key, value ?? null)}
        />
        {/* Escaped, not markup: these come from an addon manifest. */}
        {field.description && (
          <span className="text-theme-xs text-gray-500 dark:text-gray-400">{field.description}</span>
        )}
      </div>
    );
  }

  return (
    <>
      {optionBoxes(shownFields).map((box) => (
        <AdminCard key={box.heading} title={box.heading}>
          <div className="flex flex-col gap-5">{box.fields.map(optionField)}</div>
        </AdminCard>
      ))}
    </>
  );
}
