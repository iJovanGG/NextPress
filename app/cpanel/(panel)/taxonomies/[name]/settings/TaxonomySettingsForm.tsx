"use client";

import { useState, useTransition } from "react";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import OptionBoxes from "NextPress/cpanel-components/options/OptionBoxes";
import { defaultValues } from "NextPress/page-builder/element-settings/settings";
import type { TermOptionDeclaration, TermOptionValues } from "NextPress/registries/types/taxonomies";
import { loadTaxonomyOptionChoices, saveTaxonomySettingsAction } from "./actions";

export default function TaxonomySettingsForm({
  taxonomyName,
  optionFields,
  stored,
}: {
  taxonomyName: string;
  // The options the taxonomy declares, in the order they show.
  optionFields: TermOptionDeclaration[];
  // The saved values, without defaults.
  stored: TermOptionValues;
}) {
  // Only what the user changed is sent, so a stored value that is no longer valid cannot block a save.
  const [edits, setEdits] = useState<TermOptionValues>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const values = { ...defaultValues(optionFields), ...stored, ...edits };

  function save() {
    startTransition(async () => {
      const result = await saveTaxonomySettingsAction(taxonomyName, edits);
      setSaved(result.ok);
      setError(result.ok ? null : result.error);
    });
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <OptionBoxes
        fields={optionFields}
        values={values}
        loadChoices={(field, args) => loadTaxonomyOptionChoices(taxonomyName, field.key, args)}
        onChange={(key, value) => {
          setEdits((current) => ({ ...current, [key]: value }));
          setSaved(false);
        }}
      />
      {error && <p className="text-sm text-error-600 dark:text-error-400">{error}</p>}
      {saved && <p className="text-sm text-success-600 dark:text-success-400">Saved.</p>}
      <div>
        <PrimaryAdminButton type="submit" disabled={pending || Object.keys(edits).length === 0}>
          Save
        </PrimaryAdminButton>
      </div>
    </form>
  );
}
