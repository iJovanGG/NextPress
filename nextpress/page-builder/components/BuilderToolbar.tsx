"use client";

import { useCallback, useRef, useState } from "react";
import type { PageStatus } from "NextPress/db/schema/pages";
import {
  DangerAdminButton,
  LinkAdminButton,
  PrimaryAdminButton,
  SecondaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import PageStatusBadge from "NextPress/cpanel-components/PageStatusBadge";
import { ChevronDownIcon, MoonIcon, RedoIcon, SlidersIcon, SunIcon, ListIcon, UndoIcon } from "NextPress/cpanel-components/icons";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { PUBLISH_NOT_ALLOWED } from "NextPress/guards/pageTypeGuards";
import type { SaveStatus } from "../hooks/usePageDocument";
import { protectedPageMessage } from "NextPress/special-pages/protectedPageMessage";
import ViewportMenu from "./ViewportMenu";

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: "",
  loading: "Loading…",
  saving: "Saving…",
  saved: "Saved",
  error: "Failed",
};

// Spans the builder above the panel and the canvas: which page this is, how
// it is saved, and the actions that act on the whole page or session.
export default function BuilderToolbar({
  templateEditor,
  title,
  url,
  savedStatus,
  chosenStatus,
  specialLabel,
  canPublish,
  dirty,
  status,
  failure,
  onDismissFailure,
  viewport,
  onChooseViewport,
  dark,
  onToggleDark,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  treeOpen,
  onToggleTree,
  onOpenContext,
  onOpenSettings,
  onEditTitle,
  onChoose,
  onSave,
  onTrash,
}: {
  // Set when a template is open: it has no status or trash, and its settings hold only the advanced tools.
  templateEditor?: { name: string; saveLabel: string };
  title: string;
  // The page's public path, when it has one.
  url?: string;
  // The stored record's status; undefined before the first save.
  savedStatus?: PageStatus;
  // What the main button does.
  chosenStatus: PageStatus;
  // Set when the page holds a registered special type with no registered default: it must stay published.
  specialLabel?: string;
  // Whether the user may publish this page. A missing title does not block it: Publish opens the settings.
  canPublish: boolean;
  dirty: boolean;
  status: SaveStatus;
  // The failed action, shown under the save button until it is dismissed.
  failure?: { title: string; message: string };
  onDismissFailure?: () => void;
  viewport: string;
  onChooseViewport: (id: string) => void;
  // Whether the canvas shows its dark colors.
  dark: boolean;
  onToggleDark: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  treeOpen: boolean;
  onToggleTree: () => void;
  onOpenContext: () => void;
  onOpenSettings: () => void;
  onEditTitle: () => void;
  onChoose: (status: PageStatus) => void;
  onSave: () => void;
  onTrash: () => void;
}) {
  // A running load or save, or a failure, says more than "Unsaved changes";
  // "Saved" is stale as soon as something changes again.
  const busy = status === "loading" || status === "saving";
  const unsaved = dirty && !busy && status !== "error";
  const statusText = STATUS_TEXT[status];

  return (
    <div className="relative flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-4 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 items-center gap-3">
          {templateEditor ? (
            <span className="min-w-0 truncate text-theme-sm font-semibold text-gray-800 dark:text-white/90">
              {templateEditor.name}
            </span>
          ) : (
            <button
              type="button"
              onClick={onEditTitle}
              // The modal seeds its fields once, as the Settings button waits for.
              disabled={status === "loading"}
              title="Edit the title"
              className={`min-w-0 cursor-pointer truncate text-left text-theme-sm font-semibold hover:underline ${
                title ? "text-gray-800 dark:text-white/90" : "text-gray-400 dark:text-gray-500"
              }`}
            >
              {title || "Untitled page"}
            </button>
          )}

          {savedStatus && !templateEditor && <PageStatusBadge status={savedStatus} />}

          <span aria-live="polite" className="flex min-w-0">
            {unsaved ? (
              <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-0.5 text-theme-xs font-medium text-gray-700 dark:bg-white/5 dark:text-white/80">
                Unsaved changes
              </span>
            ) : (
              <span
                className={`min-w-0 truncate text-theme-xs ${
                  status === "error" ? "text-error-500" : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {statusText}
              </span>
            )}
          </span>
        </div>

        {url && (
          <div className="flex min-w-0 items-center gap-2 text-theme-xs">
            <span className="min-w-0 truncate text-gray-500 dark:text-gray-400">{url}</span>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 font-medium text-brand-500 hover:underline dark:text-brand-400"
            >
              View
            </a>
          </div>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <ViewportMenu active={viewport} onChoose={onChooseViewport} />

        <SecondaryAdminButton
          size="sm"
          onClick={onToggleDark}
          aria-label="Dark canvas"
          aria-pressed={dark}
          title={dark ? "Canvas: dark" : "Canvas: light"}
        >
          {dark ? <MoonIcon className="size-4" /> : <SunIcon className="size-4" />}
        </SecondaryAdminButton>

        <SecondaryAdminButton size="sm" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
          <UndoIcon className="size-4" />
        </SecondaryAdminButton>
        <SecondaryAdminButton size="sm" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
          <RedoIcon className="size-4" />
        </SecondaryAdminButton>

        <SecondaryAdminButton
          size="sm"
          onClick={onToggleTree}
          aria-label="Page Tree"
          aria-pressed={treeOpen}
          title={treeOpen ? "Page Tree: open" : "Page Tree: closed"}
        >
          <ListIcon className="size-4" />
        </SecondaryAdminButton>

        <SecondaryAdminButton size="sm" onClick={onOpenContext}>
          Context
        </SecondaryAdminButton>

        <SecondaryAdminButton
          size="sm"
          onClick={onOpenSettings}
          // The page modal seeds its fields once, so opening it mid-load would
          // capture empty values and write them back on OK.
          disabled={status === "loading"}
        >
          <SlidersIcon className="size-4" />
          Settings
        </SecondaryAdminButton>

        {templateEditor ? (
          <PrimaryAdminButton size="sm" onClick={onSave} disabled={busy}>
            {templateEditor.saveLabel}
          </PrimaryAdminButton>
        ) : (
          <SaveButton
            savedStatus={savedStatus}
            chosenStatus={chosenStatus}
            specialLabel={specialLabel}
            canPublish={canPublish}
            busy={busy}
            onChoose={onChoose}
            onSave={onSave}
            onTrash={onTrash}
          />
        )}
      </div>

      {/* One element: a later failure changes its text. Above the canvas, so it hides nothing of the toolbar. */}
      {failure && (
        <ErrorAlert
          title={failure.title}
          className="absolute top-full right-4 z-40 mt-2 w-96 max-w-[calc(100%-2rem)] bg-white shadow-theme-lg dark:bg-gray-900"
        >
          <p>{failure.message}</p>
          <div className="mt-2">
            <LinkAdminButton size="sm" onClick={onDismissFailure}>
              Dismiss
            </LinkAdminButton>
          </div>
        </ErrorAlert>
      )}
    </div>
  );
}

const ACTION_LABELS: Record<PageStatus, string> = {
  published: "Publish",
  draft: "Save draft",
  trash: "Trash",
};

const CHOICES: { status: PageStatus; label: string }[] = [
  { status: "published", label: "Publish" },
  { status: "draft", label: "Draft" },
  { status: "trash", label: "Trash" },
];

function disabledReason(keptPublishedLabel: string | undefined, blocked: boolean): string | undefined {
  if (keptPublishedLabel !== undefined) return protectedPageMessage(keptPublishedLabel);
  if (blocked) return PUBLISH_NOT_ALLOWED;
  return undefined;
}

// The main button does what is chosen; the arrow lists the other choices.
function SaveButton({
  savedStatus,
  chosenStatus,
  specialLabel,
  canPublish,
  busy,
  onChoose,
  onSave,
  onTrash,
}: {
  savedStatus?: PageStatus;
  chosenStatus: PageStatus;
  specialLabel?: string;
  canPublish: boolean;
  busy: boolean;
  onChoose: (status: PageStatus) => void;
  onSave: () => void;
  onTrash: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  const trash = chosenStatus === "trash";
  const Button = trash ? DangerAdminButton : PrimaryAdminButton;
  const label =
    chosenStatus === "published" && savedStatus === "published"
      ? "Update"
      : ACTION_LABELS[chosenStatus];

  return (
    <div ref={root} className="relative flex">
      <Button
        size="sm"
        onClick={trash ? onTrash : onSave}
        disabled={busy}
        className="rounded-r-none!"
      >
        {label}
      </Button>
      <Button
        size="sm"
        onClick={() => setOpen((o) => !o)}
        disabled={busy}
        aria-label="Choose how to save"
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded-l-none! border-l border-white/25 px-1.5!"
      >
        <ChevronDownIcon
          className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </Button>

      {open && (
        <ul
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 flex w-44 flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
        >
          {CHOICES.filter((choice) => choice.status !== chosenStatus).map((choice) => {
            const keepsPublished = specialLabel !== undefined && choice.status !== "published";
            const blocked = keepsPublished || (choice.status === "published" && !canPublish);
            return (
              <li key={choice.status}>
                <button
                  type="button"
                  role="menuitem"
                  disabled={blocked}
                  title={disabledReason(keepsPublished ? specialLabel : undefined, blocked)}
                  onClick={() => {
                    onChoose(choice.status);
                    close();
                  }}
                  className={`flex w-full rounded-lg px-3 py-2 text-left text-theme-sm font-medium hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-white/5 ${
                    choice.status === "trash"
                      ? "text-error-600 dark:text-error-500"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {choice.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
