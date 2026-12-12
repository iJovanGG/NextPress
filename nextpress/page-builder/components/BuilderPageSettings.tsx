"use client";

import { useState } from "react";
import {
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import { inputClasses } from "NextPress/components/input-controls/types";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { SLUG_INPUT_MAX_LENGTH } from "NextPress/db/schema/pages";
import { slugify } from "NextPress/db/queries/slug";
import { urlParentPath, type PageDocument, type PageTerms } from "../hooks/usePageDocument";
import { useSlugAvailability } from "../hooks/useSlugAvailability";
import { CORE_PAGE_TYPE, type PageMeta } from "NextPress/registries/types/pageTypes";
import { NO_CDN_CACHE_OPTION, URL_PARENT_OPTION } from "NextPress/page-types/commonPageOptions";
import type { PageTaxonomyChoice } from "NextPress/page-builder/types/pageTaxonomies";
import type { TermOption } from "NextPress/db/queries/terms";
import MultiSelectControl from "NextPress/components/input-controls/components/MultiSelectControl";
import RadioControl from "NextPress/components/input-controls/components/RadioControl";
import type { ResolvedPageOptions } from "NextPress/page-types/pageTypeRegistry";
import {
  isPageOptionVisible,
  pageOptionValues,
} from "NextPress/page-types/pageOptionConditions";
import { dependencyValuesFor } from "NextPress/page-builder/element-settings/settings";
import { validateControlValue } from "NextPress/components/input-controls/validators";
import { loadPageOptionChoices, loadTermChoices } from "../actions";
import SettingControl from "./SettingControl";
import SettingsDialog from "./SettingsDialog";
import AdvancedSettingsTab, { type SpecialTypeChoice, type TargetRegionOf } from "./AdvancedSettingsTab";
import type { DefaultContentRequest } from "../pageDefaults";
import type { DormantMove } from "NextPress/documents/dormantMove";
import { PERMANENT_REDIRECT_NOTE } from "NextPress/routing/permanentRedirectNote";

// Mirrors the storage layer's rule. Empty is allowed: it means "derive from the
// title" and is filled in on save. Capped short of the column so a copy's
// suffix still fits.
const SLUG_PATTERN = new RegExp(
  `^[a-z0-9_-]{1,${SLUG_INPUT_MAX_LENGTH}}$`,
  "i"
);

// The built-in tab after the page type's own groups. A group name cannot be this.
const ADVANCED_TAB = "@advanced";

function withoutTargetRegion(targetRegionOf: TargetRegionOf, missingRegion: string): TargetRegionOf {
  return Object.fromEntries(Object.entries(targetRegionOf).filter(([name]) => name !== missingRegion));
}

function withTargetRegion(
  targetRegionOf: TargetRegionOf,
  missingRegion: string,
  targetRegion: string | undefined
): TargetRegionOf {
  const others = withoutTargetRegion(targetRegionOf, missingRegion);
  return targetRegion === undefined ? others : { ...others, [missingRegion]: targetRegion };
}

// The chosen moves, in the order of the option list.
function movesFromTargetRegions(order: string[], targetRegionOf: TargetRegionOf): DormantMove[] {
  const moved = order.filter((missingRegion) => missingRegion in targetRegionOf);
  return moved.map((from) => ({ from, to: targetRegionOf[from] }));
}

function fieldsForTab(tab: string, options: ResolvedPageOptions | undefined) {
  if (tab === ADVANCED_TAB) return [];
  if (tab === "") return options?.ungrouped ?? [];
  return options?.groups.find((group) => group.name === tab)?.fields ?? [];
}

// Settings for the page, not for a selected element. Nothing here writes to the
// database: OK hands the values back, and Save persists them with the tree.
export default function BuilderPageSettings({
  document: pageDoc,
  focusTitle = false,
  onClose,
  options,
  taxonomies = [],
  slugPrefix,
  missingCount,
  onPurge,
  dormantRegions = [],
  liveRegions = [],
  onMoveDormant,
  openOnAdvanced = false,
  specialTypes,
  onDefaultContent,
  exportContent,
}: {
  document: PageDocument;
  // Puts the cursor in the title box when the modal opens.
  focusTitle?: boolean;
  onClose: () => void;
  // The page type's declared fields, resolved by the route: the registry is
  // server state, so it cannot be read from here.
  options?: ResolvedPageOptions;
  // The taxonomies that list the page's type, for the same reason.
  taxonomies?: PageTaxonomyChoice[];
  // The type's URL prefix, for the same reason. Display only -- it is never
  // stored on the record, and the slug box holds the bare slug.
  slugPrefix?: string;
  // The missing elements on the page, and the purge that removes them. It acts
  // at once: neither OK nor Cancel changes it.
  missingCount: number;
  onPurge: () => void;
  // The regions that the layout lacks and that hold content, the regions that it has,
  // and the move that OK applies to the regions that the author chose a target for.
  dormantRegions?: string[];
  liveRegions?: string[];
  onMoveDormant?: (moves: DormantMove[]) => void;
  // Opens on the Advanced tab, where the moves are.
  openOnAdvanced?: boolean;
  // Every registered special type, given only to a user with manage_options.
  specialTypes?: SpecialTypeChoice[];
  // What OK asks for: a marked Reset, or the type that may fill an empty page.
  onDefaultContent?: (request: DefaultContentRequest) => void;
  exportContent: () => string;
}) {
  const [title, setTitle] = useState(pageDoc.title);
  const [slug, setSlug] = useState(pageDoc.slug);
  const [error, setError] = useState<string>();
  const [meta, setMeta] = useState<PageMeta>(pageDoc.meta);
  const [createRedirectRoute, setCreateRedirectRoute] = useState(
    pageDoc.createRedirectRoute
  );

  const groups = options?.groups ?? [];
  const ungrouped = options?.ungrouped ?? [];
  const [tab, setTab] = useState(openOnAdvanced ? ADVANCED_TAB : "");
  // The target of each missing region that the author chose to move.
  const [targetRegionOf, setTargetRegionOf] = useState<TargetRegionOf>({});
  const [specialTypeChoice, setSpecialTypeChoice] = useState(pageDoc.chosenSpecialType);
  const [resetMarked, setResetMarked] = useState(false);
  const showsSpecialType = specialTypes !== undefined && pageDoc.pageType === CORE_PAGE_TYPE;

  const allFields = [...ungrouped, ...groups.flatMap((g) => g.fields)];
  const fields = fieldsForTab(tab, options).filter(
    (field) =>
      field.type !== "hidden" && isPageOptionVisible(field, allFields, meta)
  );

  const setOption = (key: string, value: unknown) =>
    setMeta((current) => ({ ...current, [key]: value }));

  const [terms, setTerms] = useState<PageTerms>(pageDoc.terms);

  // A page hangs under its type root or under one of its routable terms.
  const urlParentId = meta[URL_PARENT_OPTION];
  const typeRootPath = `/${slugPrefix ? `${slugPrefix}/` : ""}`;
  const routableTerms = (current: PageTerms) =>
    taxonomies
      .filter((taxonomy) => taxonomy.routable)
      .flatMap((taxonomy) => current[taxonomy.name] ?? []);
  const showUrlParent =
    !pageDoc.fixedUrl &&
    pageDoc.pageType !== CORE_PAGE_TYPE && taxonomies.some((taxonomy) => taxonomy.routable);
  const urlParentOptions = [
    { value: "", label: typeRootPath },
    ...routableTerms(terms).map((term) => ({ value: term.value, label: `/${term.urlPath}/` })),
  ];
  const urlParentValue = typeof urlParentId === "number" ? String(urlParentId) : "";
  const urlPrefix = showUrlParent
    ? (urlParentOptions.find((option) => option.value === urlParentValue)?.label ?? typeRootPath)
    : typeRootPath;

  // Unselecting the url parent's term moves the page back to its type root.
  const setTaxonomyTerms = (name: string, chosen: TermOption[]) => {
    const next = { ...terms, [name]: chosen };
    setTerms(next);
    if (
      typeof urlParentId === "number" &&
      terms[name]?.some((term) => term.value === String(urlParentId)) &&
      !routableTerms(next).some((term) => term.value === String(urlParentId))
    ) {
      setOption(URL_PARENT_OPTION, null);
    }
  };

  // Seeded once: the modal is mounted only while open, and re-syncing would
  // overwrite an edit in progress.

  const trimmedSlug = slug.trim();
  // A published page's url moves with a new slug or a new url parent.
  const movesUrl =
    pageDoc.savedStatus === "published" &&
    (trimmedSlug !== pageDoc.savedSlug || urlParentPath(meta, terms) !== pageDoc.savedUrlParentPath);
  const slugValid = trimmedSlug === "" || SLUG_PATTERN.test(trimmedSlug);
  const slugCheck = useSlugAvailability(
    slug,
    pageDoc.savedSlug,
    pageDoc.id,
    slugValid,
    pageDoc.pageType
  );

  // Waits for the check: a pending response may report the slug as taken.
  const okDisabled =
    slugCheck.kind === "checking" ||
    slugCheck.kind === "invalid" ||
    slugCheck.kind === "taken";

  // Validated here so a bad value is caught while its field is on screen; the
  // server enforces both rules again.
  const confirm = () => {
    if (trimmedSlug !== "" && !SLUG_PATTERN.test(trimmedSlug)) {
      setError("Slug must be 1-64 letters, numbers, hyphens or underscores.");
      return;
    }

    if (slugCheck.kind === "taken") {
      setError(`The slug "${trimmedSlug}" is already taken.`);
      return;
    }

    // The same rules the save path runs again on the server, where the field
    // list comes from the declarations rather than from this payload.
    for (const field of allFields) {
      if (!isPageOptionVisible(field, allFields, meta)) continue;

      const invalid = validateControlValue(field, meta[field.key]);
      if (invalid) {
        setError(`${field.label ?? field.key}: ${invalid}`);
        return;
      }
    }

    const moves = movesFromTargetRegions(dormantRegions, targetRegionOf);
    if (moves.length > 0) onMoveDormant?.(moves);

    pageDoc.setMeta({
      title: title.trim(),
      slug: trimmedSlug,
      meta,
      terms,
      createRedirectRoute,
      ...(showsSpecialType && { specialType: specialTypeChoice }),
    });

    // A user without the select resets to the stored type. The select gives "" for none.
    let chosenType = pageDoc.specialType;
    if (showsSpecialType) chosenType = specialTypeChoice === "" ? undefined : specialTypeChoice;
    const fillsPage = showsSpecialType && chosenType !== undefined;
    const request: DefaultContentRequest = { reset: resetMarked, specialType: chosenType };
    if (resetMarked || fillsPage) onDefaultContent?.(request);
    onClose();
  };

  return (
    <SettingsDialog title="Page settings" onClose={onClose}>
      <div
        role="tablist"
        className="flex border-b border-gray-200 px-4 dark:border-gray-800"
      >
        {[{ name: "", label: "General" }, ...groups, { name: ADVANCED_TAB, label: "Advanced" }].map((entry) => (
          <button
            key={entry.name}
            type="button"
            role="tab"
            aria-selected={tab === entry.name}
            onClick={() => setTab(entry.name)}
            className={`-mb-px flex-1 border-b-2 px-3 py-2.5 text-sm font-medium ${
              tab === entry.name
                ? "border-brand-500 text-gray-900 dark:border-white dark:text-white"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {/* A resting height, so switching tabs does not resize the dialog under
          the pointer, while content past it grows the panel rather than
          scrolling inside a fixed box. Capped against the viewport as well as
          in rem: a flat floor keeps its height on a short screen and pushes
          the footer out of the panel. */}
      <div className="flex min-h-[min(20rem,40vh)] flex-col gap-5 overflow-y-auto p-6">
        {/* The built-ins keep their own validation: an async slug check
            and the publish rule do not fit a SettingField. */}
        {tab === "" && (
          <>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="page-settings-title"
              className="text-sm font-medium text-gray-700 dark:text-gray-400"
            >
              Title
            </label>
            <input
              id="page-settings-title"
              type="text"
              autoFocus={focusTitle}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Untitled page"
              className={inputClasses("regular")}
            />
          </div>

          {!pageDoc.fixedUrl && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="page-settings-slug"
              className="text-sm font-medium text-gray-700 dark:text-gray-400"
            >
              Slug
            </label>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">{urlPrefix}</span>
              <input
                id="page-settings-slug"
                type="text"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                maxLength={SLUG_INPUT_MAX_LENGTH}
                placeholder={slugify(title) || "generated-from-title"}
                className={`min-w-0 flex-1 ${inputClasses("regular")}`}
              />
            </div>

            {slugCheck.kind === "idle" && (
              <p className="text-theme-xs text-gray-500 dark:text-gray-400">
                Leave empty to generate from the title.
              </p>
            )}

            {slugCheck.kind === "invalid" && (
              <p className="text-theme-xs text-error-500">
                Use only letters, numbers, hyphens or underscores.
              </p>
            )}

            {slugCheck.kind === "checking" && (
              <p className="text-theme-xs text-gray-500 dark:text-gray-400">Checking availability…</p>
            )}

            {slugCheck.kind === "available" && (
              <p className="text-theme-xs text-success-600 dark:text-success-500">
                Available
              </p>
            )}

            {slugCheck.kind === "taken" && (
              <p className="text-theme-xs text-warning-600 dark:text-warning-400">
                Taken. Use{" "}
                <button
                  type="button"
                  onClick={() => setSlug(slugCheck.suggestion)}
                  className="font-medium underline"
                >
                  {slugCheck.suggestion}
                </button>
                ?
              </p>
            )}

            {slugCheck.kind === "failed" && (
              <p className="text-theme-xs text-error-500">
                Could not check availability.
              </p>
            )}

            {movesUrl && (
              <>
                <label className="flex items-center gap-2 text-theme-xs text-gray-600 dark:text-gray-400">
                  <input
                    type="checkbox"
                    checked={createRedirectRoute}
                    onChange={(event) => setCreateRedirectRoute(event.target.checked)}
                  />
                  Redirect the old URL
                </label>
                {createRedirectRoute && (
                  <p className="text-theme-xs text-gray-500 dark:text-gray-400">
                    {PERMANENT_REDIRECT_NOTE}
                  </p>
                )}
              </>
            )}
          </div>
          )}

          {showUrlParent && (
            <div className="flex flex-col gap-1.5">
              <span
                id="page-settings-url-parent-label"
                className="text-sm font-medium text-gray-700 dark:text-gray-400"
              >
                URL parent
              </span>
              <RadioControl
                type="radio"
                name="urlParentId"
                options={urlParentOptions}
                value={urlParentValue}
                onChange={(next) =>
                  setOption(URL_PARENT_OPTION, next ? Number(next) : null)
                }
              />
            </div>
          )}

          {taxonomies.map((taxonomy) => (
            <div key={taxonomy.name} className="flex flex-col gap-1.5">
              <label
                htmlFor={`page-settings-terms-${taxonomy.name}`}
                className="text-sm font-medium text-gray-700 dark:text-gray-400"
              >
                {taxonomy.label}
              </label>
              <MultiSelectControl<TermOption>
                type="multiselect"
                name={`terms.${taxonomy.name}`}
                id={`page-settings-terms-${taxonomy.name}`}
                disabled={!taxonomy.canAssign}
                value={terms[taxonomy.name]}
                loadMore={(page) => loadTermChoices(pageDoc.pageType, taxonomy.name, "", page)}
                search={(text, page) =>
                  loadTermChoices(pageDoc.pageType, taxonomy.name, text, page)
                }
                listLabel={(term) => `${"— ".repeat(term.depth)}${term.label}`}
                onChange={(chosen) => setTaxonomyTerms(taxonomy.name, chosen ?? [])}
              />
            </div>
          ))}
          </>
        )}

        {tab === ADVANCED_TAB && (
          <AdvancedSettingsTab
            missingCount={missingCount}
            onPurge={onPurge}
            dormantMoves={{
              missing: dormantRegions,
              live: liveRegions,
              targetRegionOf,
              onChooseTargetRegion: (missingRegion, targetRegion) =>
                setTargetRegionOf((current) => withTargetRegion(current, missingRegion, targetRegion)),
            }}
            specialType={
              showsSpecialType
                ? {
                    types: specialTypes,
                    value: specialTypeChoice,
                    onChange: setSpecialTypeChoice,
                    lockedLabel: pageDoc.keepsSpecialType ? pageDoc.specialLabel : undefined,
                  }
                : undefined
            }
            resetContent={{ marked: resetMarked, onToggle: () => setResetMarked((marked) => !marked) }}
            cdnPageId={pageDoc.id}
            noCdnCache={{
              checked: meta[NO_CDN_CACHE_OPTION] === true,
              onChange: (checked) => setOption(NO_CDN_CACHE_OPTION, checked),
            }}
            exportContent={exportContent}
          />
        )}

        {fields.map((field) => {
          const value = meta[field.key] ?? field.default;
          return (
            <div key={field.key} className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-400">
                {field.label ?? field.key}
              </label>

              <SettingControl
                field={field}
                value={value}
                dependencyValues={dependencyValuesFor(
                  field,
                  pageOptionValues(allFields, meta)
                )}
                loadOptions={(args) =>
                  loadPageOptionChoices(pageDoc.pageType, field.key, args)
                }
                // Null, not undefined: the save skips an undefined value, so
                // a cleared field would keep its stored one.
                onChange={(next) => setOption(field.key, next ?? null)}
              />

              {/* Escaped, not markup: these come from a plugin manifest. */}
              {field.description && (
                <span className="text-theme-xs text-gray-500 dark:text-gray-400">
                  {field.description}
                </span>
              )}
            </div>
          );
        })}

        {error && <ErrorAlert>{error}</ErrorAlert>}
      </div>

      <div className="flex shrink-0 justify-end gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
        <SecondaryAdminButton onClick={onClose}>Cancel</SecondaryAdminButton>

        <PrimaryAdminButton onClick={confirm} disabled={okDisabled}>
          OK
        </PrimaryAdminButton>
      </div>
    </SettingsDialog>
  );
}
