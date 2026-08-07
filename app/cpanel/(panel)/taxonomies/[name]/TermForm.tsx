"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import type { TermListing } from "NextPress/db/queries/terms";
import { createTermAction, loadTermOptionChoices, updateTermAction } from "./actions";
import { defaultValues } from "NextPress/page-builder/element-settings/settings";
import type { TermOptionDeclaration, TermOptionValues } from "NextPress/registries/types/taxonomies";
import { inputClasses } from "NextPress/components/input-controls/types";
import { PERMANENT_REDIRECT_NOTE } from "NextPress/routing/permanentRedirectNote";
import AdminCard from "NextPress/cpanel-components/AdminCard";
import OptionBoxes from "NextPress/cpanel-components/options/OptionBoxes";

const FIELD = inputClasses("regular");

// Add when `id` is absent, Edit otherwise.
export default function TermForm({
  taxonomyName,
  listHref,
  id,
  routable = false,
  initial,
  optionFields,
  parents,
}: {
  taxonomyName: string;
  listHref: string;
  id?: number;
  // A routable taxonomy serves each item at a public URL, so a new slug moves it.
  routable?: boolean;
  initial: { title: string; slug: string; parentId: number | null; options: TermOptionValues };
  // The options the taxonomy declares, in the order they show.
  optionFields: TermOptionDeclaration[];
  parents: TermListing[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [parentId, setParentId] = useState(initial.parentId);
  const [options, setOptions] = useState(initial.options);
  const optionValues = { ...defaultValues(optionFields), ...options };
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // An item cannot move under itself or its own children.
  const excluded = id === undefined ? new Set<number>() : subtreeOf(id, parents);
  // An empty slug comes from the title, which usually changes the URL too.
  const movesUrl =
    routable && id !== undefined && (slug.trim() !== initial.slug || parentId !== initial.parentId);

  function save() {
    startTransition(async () => {
      const input = { title, slug, parentId, options };
      const result =
        id === undefined
          ? await createTermAction(taxonomyName, input)
          : await updateTermAction(taxonomyName, id, input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(listHref);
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
      <AdminCard>
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Title</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} className={FIELD} autoFocus />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Slug</span>
            <input
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              placeholder="From the title when empty"
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Parent</span>
            <select
              value={parentId ?? ""}
              onChange={(event) => setParentId(event.target.value === "" ? null : Number(event.target.value))}
              className={FIELD}
            >
              <option value="">(none)</option>
              {parents
                .filter((parent) => !excluded.has(parent.id))
                .map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {`${"— ".repeat(parent.depth)}${parent.title}`}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </AdminCard>
      <OptionBoxes
        fields={optionFields}
        values={optionValues}
        loadChoices={(field, args) => loadTermOptionChoices(taxonomyName, field.key, args)}
        onChange={(key, value) => setOptions((current) => ({ ...current, [key]: value }))}
      />
      {movesUrl && <p className="text-theme-xs text-gray-500 dark:text-gray-400">{PERMANENT_REDIRECT_NOTE}</p>}
      {error && <p className="text-sm text-error-600 dark:text-error-400">{error}</p>}
      <div>
        <PrimaryAdminButton type="submit" disabled={pending || title.trim() === ""}>
          {id === undefined ? "Add" : "Save"}
        </PrimaryAdminButton>
      </div>
    </form>
  );
}

function subtreeOf(id: number, terms: TermListing[]): Set<number> {
  const found = new Set([id]);
  // Terms come in tree order, so a child always follows its parent.
  for (const term of terms) {
    if (term.parentId !== null && found.has(term.parentId)) found.add(term.id);
  }
  return found;
}
