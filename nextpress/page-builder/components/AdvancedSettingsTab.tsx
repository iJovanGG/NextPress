"use client";

import { useRef, useState, useTransition } from "react";
import { purgePageCdn, type PurgePageCdnResult } from "NextPress/page-builder/actions";
import AdminButton, { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { inputClasses } from "NextPress/components/input-controls/types";

export function missingElementsLabel(count: number): string {
  return `Remove ${count} missing element${count === 1 ? "" : "s"}`;
}

// The live region that the author chose to receive the content of a missing
// region, by the name of the missing region.
export type TargetRegionOf = Record<string, string>;

// The moves of missing regions into live regions. OK applies the chosen ones.
export interface DormantMoveOptions {
  missing: string[];
  live: string[];
  targetRegionOf: TargetRegionOf;
  onChooseTargetRegion: (missingRegion: string, targetRegion: string | undefined) => void;
}

export interface SpecialTypeChoice {
  name: string;
  label: string;
}

// The special type select. Its value is "" for none.
export interface SpecialTypeOptions {
  types: SpecialTypeChoice[];
  value: string;
  onChange: (name: string) => void;
  // The label of a stored type with no registered default: the select is disabled.
  lockedLabel?: string;
}

// Reset to default content, marked for OK like a region move.
export interface ResetContentOptions {
  marked: boolean;
  onToggle: () => void;
}

const HINT_CLASSES = "text-theme-xs text-gray-500 dark:text-gray-400";

function SpecialTypeSelect({ types, value, onChange, lockedLabel }: SpecialTypeOptions) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor="page-settings-special-type" className="text-sm font-medium text-gray-700 dark:text-gray-400">
        Convert to special page
      </label>
      <select
        id="page-settings-special-type"
        value={value}
        disabled={lockedLabel !== undefined}
        onChange={(event) => onChange(event.target.value)}
        className={inputClasses("regular")}
      >
        <option value="">None</option>
        {types.map((type) => (
          <option key={type.name} value={type.name}>
            {type.label}
          </option>
        ))}
      </select>
      <p className={HINT_CLASSES}>
        {lockedLabel !== undefined
          ? `Assign another page to ${lockedLabel} first`
          : "Save sets the type. An empty page gets the default content of the type when you press OK."}
      </p>
    </div>
  );
}

function ResetContentButton({ marked, onToggle }: ResetContentOptions) {
  // A marked reset shows as the primary button, since the pressed state has no other look.
  return (
    <div className="flex flex-col items-start gap-1.5">
      <AdminButton variant={marked ? "primary" : "secondary"} aria-pressed={marked} onClick={onToggle}>
        Reset to default content
      </AdminButton>
      <p className={HINT_CLASSES}>
        Replaces the content and the page styles with the default when you press OK. Save keeps them.
      </p>
    </div>
  );
}

function DormantMoveOption({ region, live, targetRegionOf, onChooseTargetRegion }: Omit<DormantMoveOptions, "missing"> & { region: string }) {
  const chosenTargetRegion = targetRegionOf[region];

  if (live.length === 1) {
    const [onlyLiveRegion] = live;
    const isChosen = chosenTargetRegion !== undefined;
    // A chosen move shows as the primary button, since the pressed state has no other look.
    return (
      <AdminButton
        variant={isChosen ? "primary" : "secondary"}
        aria-pressed={isChosen}
        onClick={() => onChooseTargetRegion(region, isChosen ? undefined : onlyLiveRegion)}
      >
        {`Move ${region} into ${onlyLiveRegion}`}
      </AdminButton>
    );
  }

  const id = `dormant-move-${region}`;
  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-gray-700 dark:text-gray-400">
        {`Move ${region} into`}
      </label>
      <select
        id={id}
        value={chosenTargetRegion ?? ""}
        onChange={(event) => onChooseTargetRegion(region, event.target.value || undefined)}
        className={inputClasses("regular")}
      >
        <option value="">Do not move</option>
        {live.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

function ExportContentButton({ exportContent }: { exportContent: () => string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const failedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const copy = async () => {
    clearTimeout(failedTimer.current);
    setFailed(false);
    try {
      await navigator.clipboard.writeText(exportContent());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setFailed(true);
      failedTimer.current = setTimeout(() => setFailed(false), 5000);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1.5">
      <SecondaryAdminButton onClick={() => void copy()}>
        {copied ? "Copied" : "Export page content"}
      </SecondaryAdminButton>
      <p className={HINT_CLASSES}>
        Copies the content and the styles as one JSON object. Put <code>content</code> in the content file and{" "}
        <code>styles</code> in the styles file of an addon default.
      </p>
      {failed && (
        <ErrorAlert className="w-full">
          The content was not copied. The browser blocked access to the clipboard.
        </ErrorAlert>
      )}
    </div>
  );
}

function PurgeCdnButton({ pageId }: { pageId: number }) {
  const [result, setResult] = useState<PurgePageCdnResult>();
  const [pending, startTransition] = useTransition();

  const purge = () => startTransition(async () => setResult(await purgePageCdn(pageId)));

  return (
    <div className="flex flex-col items-start gap-1.5">
      <SecondaryAdminButton onClick={purge} disabled={pending}>
        {pending ? "Deleting..." : "Delete cache"}
      </SecondaryAdminButton>
      <p className={HINT_CLASSES}>
        Deletes the CDN cache of this page and of the pages under its URL. The saved URL is used, not an unsaved change.
      </p>
      {result && "error" in result && <ErrorAlert className="w-full">{result.error}</ErrorAlert>}
      {result && "queuedWithinSeconds" in result && (
        <p role="status" className={HINT_CLASSES}>
          {`Purge queued. It runs within ${result.queuedWithinSeconds} seconds.`}
        </p>
      )}
    </div>
  );
}

export interface NoCdnCacheOptions {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function NoCdnCacheToggle({ checked, onChange }: NoCdnCacheOptions) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-400">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        Do not save this page in the CDN cache
      </label>
      <p className={HINT_CLASSES}>
        Each visit to this page then reaches the server. Save applies it, and deletes the cached copy of the page.
      </p>
    </div>
  );
}

// The tools that change the whole document. The reset is given only where the editor has one.
// The CDN cache button is given only for a saved page.
export default function AdvancedSettingsTab({
  missingCount,
  onPurge,
  reset,
  dormantMoves,
  specialType,
  resetContent,
  cdnPageId,
  noCdnCache,
  exportContent,
}: {
  missingCount: number;
  onPurge: () => void;
  dormantMoves?: DormantMoveOptions;
  reset?: { onReset: () => void; disabled?: boolean };
  specialType?: SpecialTypeOptions;
  resetContent?: ResetContentOptions;
  cdnPageId?: number;
  noCdnCache?: NoCdnCacheOptions;
  exportContent: () => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ExportContentButton exportContent={exportContent} />
      <hr className="border-gray-200 dark:border-gray-800" />

      <div className="flex flex-col items-start gap-1.5">
        <SecondaryAdminButton onClick={onPurge} disabled={missingCount === 0}>
          {missingElementsLabel(missingCount)}
        </SecondaryAdminButton>
        <p className="text-theme-xs text-gray-500 dark:text-gray-400">
          Removes the elements that are missing from the registry, with their children. Undo brings them back.
        </p>
      </div>

      {dormantMoves && dormantMoves.live.length > 0 && dormantMoves.missing.length > 0 && (
        <>
          <hr className="border-gray-200 dark:border-gray-800" />
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-400">
              Content from regions that are no longer in the page layout
            </label>
            <p className={HINT_CLASSES}>
              Moves the content to the end of the region that you choose when you press OK. If you save the page
              without moving it, the content is deleted from the database.
            </p>
          </div>
          <div className="flex flex-col items-start gap-4">
            {dormantMoves.missing.map((missing) => (
              <DormantMoveOption key={missing} region={missing} live={dormantMoves.live} targetRegionOf={dormantMoves.targetRegionOf} onChooseTargetRegion={dormantMoves.onChooseTargetRegion} />
            ))}
          </div>
          {reset && <hr className="border-gray-200 dark:border-gray-800" />}
        </>
      )}

      {reset && (
        <div className="flex flex-col items-start gap-1.5">
          <SecondaryAdminButton onClick={reset.onReset} disabled={reset.disabled}>
            Reset to default
          </SecondaryAdminButton>
          <p className="text-theme-xs text-gray-500 dark:text-gray-400">
            Puts the default content and styles on the canvas. Save keeps them.
          </p>
        </div>
      )}

      {specialType && (
        <>
          <hr className="border-gray-200 dark:border-gray-800" />
          <SpecialTypeSelect {...specialType} />
        </>
      )}

      {resetContent && (
        <>
          <hr className="border-gray-200 dark:border-gray-800" />
          <ResetContentButton {...resetContent} />
        </>
      )}

      {noCdnCache && (
        <>
          <hr className="border-gray-200 dark:border-gray-800" />
          <NoCdnCacheToggle {...noCdnCache} />
        </>
      )}

      {cdnPageId !== undefined && (
        <>
          <hr className="border-gray-200 dark:border-gray-800" />
          <PurgeCdnButton pageId={cdnPageId} />
        </>
      )}
    </div>
  );
}
