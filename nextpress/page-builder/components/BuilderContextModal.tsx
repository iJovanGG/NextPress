"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import { CloseIcon } from "NextPress/cpanel-components/icons";
import { inputClasses } from "NextPress/components/input-controls/types";
import { listSimulationRoles, resolveSimulationRole, searchSimulationUsers } from "../actions";
import { loadTemplatePage, searchArchiveTerms, searchTemplatePages } from "../templateActions";
import {
  defaultArchiveTaxonomy,
  type ArchiveChoice,
  type ArchiveTaxonomyChoice,
  type ArchiveTermChoice,
} from "../archiveSimulation";
import { SIMULATION_USERS_PER_PAGE, type SimulationUser } from "../simulationUsers";
import { SIMULATION_PAGES_PER_PAGE, type SimulatedTemplatePage, type TemplatePage } from "../simulationPages";
import { ARCHIVE, type TemplateType } from "NextPress/registries/types/templates";
import SearchSelectControl from "NextPress/components/input-controls/components/SearchSelectControl";
import type { MultiSelectPage, SelectOption } from "NextPress/components/input-controls/types";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

type SimulatedUser = SimulatedPageContext["user"];

// What the modal chooses. The three parts change together.
export interface ContextChoice {
  user?: SimulatedUser;
  // The user behind `user.userId`, for the label: the simulated user holds only the id.
  chosenUser?: SimulationUser;
  // The stored page that stands in for the placeholder page of a template editor.
  page?: SimulatedTemplatePage;
  // The taxonomy and term that an archive layout editor simulates.
  archive?: ArchiveChoice;
}

// Anonymous is the absence of a user, so the select needs a value to stand for
// it. Empty is safe: a role name is a primary key and cannot be blank.
const ANONYMOUS = "";

interface UserOption extends SelectOption {
  email: string;
}

function toOption(user: SimulationUser): UserOption {
  return { value: user.id, label: user.name, email: user.email };
}

function toUser(option: UserOption): SimulationUser {
  return { id: option.value, name: option.label, email: option.email };
}

// One list page of the terms of the taxonomy, as the search select reads it.
async function termsPage(taxonomyName: string, text: string, page: number): Promise<MultiSelectPage<ArchiveTermChoice>> {
  const found = await searchArchiveTerms(taxonomyName, text, page);
  return { options: found.options, hasMore: found.hasMore };
}

interface PageOption extends SelectOption {
  pageType: string;
  status: string;
}

function toPageOption(page: Pick<TemplatePage, "id" | "title" | "pageType" | "status">): PageOption {
  return { value: String(page.id), label: page.title, pageType: page.pageType, status: page.status };
}

// One list page of the pages that the edited template renders, as the search select reads it.
async function pagesPage(
  templateEditor: { pageType: string; templateType: TemplateType },
  text: string,
  page: number
): Promise<MultiSelectPage<PageOption>> {
  const found = await searchTemplatePages(templateEditor.templateType, templateEditor.pageType, text, page);
  return { options: found.pages.map(toPageOption), hasMore: page * SIMULATION_PAGES_PER_PAGE < found.total };
}

// One list page of the role's users, as the search select reads it.
async function usersPage(
  role: string,
  text: string,
  page: number,
  onRefused: () => void
): Promise<MultiSelectPage<UserOption>> {
  const found = await searchSimulationUsers(role, text, page);
  if (!found.allowed) onRefused();
  return { options: found.users.map(toOption), hasMore: page * SIMULATION_USERS_PER_PAGE < found.total };
}

// Simulates who is making the request, so an element whose loader branches on
// the user can be seen as that user. Nothing here reaches the database: OK hands
// the choice back and the canvas sends it with the next load.
export default function BuilderContextModal({
  choice,
  canListUsers,
  templateEditor,
  onApply,
  onClose,
}: {
  choice: ContextChoice;
  // Whether the builder user may list users, which the user search needs.
  canListUsers: boolean;
  // Set when the builder edits a template, which lets the user simulate a page that it renders.
  templateEditor?: { pageType: string; templateType: TemplateType; archiveTaxonomies?: ArchiveTaxonomyChoice[] };
  onApply: (choice: ContextChoice) => void;
  onClose: () => void;
}) {
  const [roles, setRoles] = useState<{ name: string; label: string }[]>();

  // Seeded once, like the page settings modal: re-syncing would overwrite a
  // choice in progress.
  const [role, setRole] = useState(choice.user?.role ?? ANONYMOUS);
  const [chosen, setChosen] = useState(choice.chosenUser);
  const [pageOption, setPageOption] = useState(choice.page && toPageOption(choice.page));
  const [pageFailed, setPageFailed] = useState(false);
  const archiveTaxonomies = templateEditor?.archiveTaxonomies ?? [];
  const archiveEditor = templateEditor?.templateType === ARCHIVE;
  const [taxonomyName, setTaxonomyName] = useState(
    choice.archive?.taxonomyName ?? defaultArchiveTaxonomy(templateEditor?.pageType ?? "", archiveTaxonomies)
  );
  const [termOption, setTermOption] = useState(choice.archive?.term);
  // Set when ListUsers was revoked after the builder opened.
  const [usersRefused, setUsersRefused] = useState(false);

  const refuseUsers = () => {
    setUsersRefused(true);
    setChosen(undefined);
  };

  // The capabilities are fetched on OK rather than on selection, so browsing the
  // dropdown costs nothing.
  const [resolving, setResolving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    listSimulationRoles()
      .then((result) => {
        if (!cancelled) setRoles(result);
      })
      .catch(() => {
        if (!cancelled) setRoles([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const confirm = async () => {
    setResolving(true);
    setFailed(false);
    setPageFailed(false);

    const anonymous = role === ANONYMOUS;
    // The page keeps its stored copy when it was not changed, so OK does not load it again.
    const selectedPage = pageOption?.value === String(choice.page?.id) ? choice.page : undefined;
    const page =
      pageOption === undefined
        ? undefined
        : (selectedPage ?? (await loadTemplatePage(Number(pageOption.value)).catch(() => undefined)));
    const resolved =
      anonymous ? undefined : await resolveSimulationRole(role, chosen?.id).catch(() => undefined);

    setResolving(false);

    if (pageOption !== undefined && !page) {
      setPageFailed(true);
      return;
    }

    // Applying a role with no capabilities would simulate a broken account
    // rather than report a failure, so the modal stays open instead.
    if (!anonymous && !resolved) {
      setFailed(true);
      return;
    }

    onApply({
      user: resolved,
      chosenUser: anonymous ? undefined : chosen,
      page,
      ...(archiveEditor && taxonomyName !== undefined && { archive: { taxonomyName, term: termOption } }),
    });
    onClose();
  };

  const okDisabled = resolving;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulated context"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onMouseDown={(event) => {
        // Only the backdrop itself closes, so a drag ending outside the dialog
        // does not discard the choice.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-72 flex items-center justify-center bg-gray-900/50 p-6 backdrop-blur-sm"
    >
      <div className="flex w-full max-w-md flex-col rounded-2xl bg-white shadow-theme-xl dark:bg-gray-900">
        <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-6 py-4 dark:border-gray-800">
          <span className="text-theme-xl font-semibold text-gray-800 dark:text-white/90">
            Simulated context
          </span>

          <button
            type="button"
            aria-label="Close simulated context"
            onClick={onClose}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>

        {/* No clipping or scrolling: the search lists open below the fields, past the modal. */}
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="context-role"
              className="text-sm font-medium text-gray-700 dark:text-gray-400"
            >
              Role
            </label>
            <select
              id="context-role"
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
                setChosen(undefined);
                setFailed(false);
              }}
              className={inputClasses("regular")}
            >
              <option value={ANONYMOUS}>Anonymous</option>
              {(roles ?? []).map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.label}
                </option>
              ))}
            </select>
            <p className="text-theme-xs text-gray-500 dark:text-gray-400">
              Anonymous simulates a signed-out visitor.
            </p>
            {failed && (
              <p className="text-theme-xs text-error-500">
                Could not load that role. Try again.
              </p>
            )}
          </div>

          {role !== ANONYMOUS && canListUsers && usersRefused && (
            <p className="text-theme-xs text-error-500">
              You can no longer list users. The role applies to any user of it.
            </p>
          )}

          {role !== ANONYMOUS && canListUsers && !usersRefused && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="context-user"
                className="text-sm font-medium text-gray-700 dark:text-gray-400"
              >
                User
              </label>
              {/* Keyed by role: the loaded lists belong to one role. */}
              <SearchSelectControl<UserOption>
                key={role}
                type="searchselect"
                id="context-user"
                name="context-user"
                value={chosen && toOption(chosen)}
                placeholder="Any user of the role"
                loadMore={(page) => usersPage(role, "", page, refuseUsers)}
                search={(text, page) => usersPage(role, text, page, refuseUsers)}
                listLabel={(option) => `${option.label} · ${option.email}`}
                onChange={(option) => {
                  setChosen(option && toUser(option));
                  setFailed(false);
                }}
              />
            </div>
          )}

          {archiveEditor && archiveTaxonomies.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="context-taxonomy" className="text-sm font-medium text-gray-700 dark:text-gray-400">
                Taxonomy
              </label>
              <select
                id="context-taxonomy"
                value={taxonomyName}
                onChange={(event) => {
                  setTaxonomyName(event.target.value);
                  setTermOption(undefined);
                }}
                className={inputClasses("regular")}
              >
                {archiveTaxonomies.map((entry) => (
                  <option key={entry.name} value={entry.name}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {archiveEditor && taxonomyName !== undefined && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="context-term" className="text-sm font-medium text-gray-700 dark:text-gray-400">
                Term
              </label>
              {/* Keyed by taxonomy: the loaded lists belong to one taxonomy. */}
              <SearchSelectControl<ArchiveTermChoice>
                key={taxonomyName}
                type="searchselect"
                id="context-term"
                name="context-term"
                value={termOption}
                placeholder="The taxonomy root"
                loadMore={(page) => termsPage(taxonomyName, "", page)}
                search={(text, page) => termsPage(taxonomyName, text, page)}
                listLabel={(option) => `${"— ".repeat(option.depth)}${option.label}`}
                onChange={setTermOption}
              />
            </div>
          )}

          {templateEditor && !archiveEditor && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="context-page"
                className="text-sm font-medium text-gray-700 dark:text-gray-400"
              >
                Page
              </label>
              <SearchSelectControl<PageOption>
                type="searchselect"
                id="context-page"
                name="context-page"
                value={pageOption}
                placeholder="The placeholder page"
                loadMore={(page) => pagesPage(templateEditor, "", page)}
                search={(text, page) => pagesPage(templateEditor, text, page)}
                listLabel={(option) => (
                  <>
                    <span className="block">{option.label}</span>
                    <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                      {option.pageType} · {option.status}
                    </span>
                  </>
                )}
                onChange={(option) => {
                  setPageOption(option);
                  setPageFailed(false);
                }}
              />
              {pageFailed && (
                <p className="text-theme-xs text-error-500">Could not load that page. Try again.</p>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <SecondaryAdminButton onClick={onClose}>Cancel</SecondaryAdminButton>

          <PrimaryAdminButton onClick={() => void confirm()} disabled={okDisabled}>
            {resolving ? "Loading…" : "OK"}
          </PrimaryAdminButton>
        </div>
      </div>
    </div>,
    window.document.body
  );
}
