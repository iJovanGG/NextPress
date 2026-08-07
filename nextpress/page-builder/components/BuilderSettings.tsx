"use client";

import { useState } from "react";
import {
  defaultValues,
  dependencyValuesFor,
  visibleFields,
} from "NextPress/page-builder/element-settings/settings";
import { validateControlValue } from "NextPress/components/input-controls/validators";
import {
  advancedSections,
  attributeSettings,
  hostStyleSettings,
} from "NextPress/page-builder/element-settings/styleSettings";
import { DESKTOP, VIEWPORTS, viewportById } from "../viewports";
import { ViewportIconFor, widthLabel } from "./ViewportMenu";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import type { BuilderManager } from "../hooks/useBuilderManager";
import { loadSettingOptions } from "../actions";
import SettingControl from "./SettingControl";
import {
  ChevronDownIcon,
  CloseIcon,
  CollapseAllIcon,
  MoonIcon,
  ResetIcon,
} from "NextPress/cpanel-components/icons";

type TabId = "content" | "style" | "advanced";

const TABS: { id: TabId; label: string }[] = [
  { id: "content", label: "Content" },
  { id: "style", label: "Style" },
  { id: "advanced", label: "Advanced" },
];

const TINT_CLASSES = {
  hover:
    "[&_input]:bg-blue-50 [&_select]:bg-blue-50 [&_textarea]:bg-blue-50 dark:[&_input]:bg-blue-500/10 dark:[&_select]:bg-blue-500/10 dark:[&_textarea]:bg-blue-500/10",
  dark: "[&_input]:bg-violet-50 [&_select]:bg-violet-50 [&_textarea]:bg-violet-50 dark:[&_input]:bg-violet-500/10 dark:[&_select]:bg-violet-500/10 dark:[&_textarea]:bg-violet-500/10",
  darkHover:
    "[&_input]:bg-purple-100 [&_select]:bg-purple-100 [&_textarea]:bg-purple-100 dark:[&_input]:bg-purple-500/25 dark:[&_select]:bg-purple-500/25 dark:[&_textarea]:bg-purple-500/25",
};

const ADVANCED_FIELDS: ElementSettingField[] = [...hostStyleSettings, ...attributeSettings];

// Scrolls the row into view and pulses a ring around it, once for each request.
function showFocus(element: HTMLElement | null, id: number) {
  if (!element || element.dataset.focused === String(id)) return;
  element.dataset.focused = String(id);
  element.scrollIntoView?.({ block: "nearest" });
  element.animate?.(
    [{ boxShadow: "0 0 0 0 rgba(70, 95, 255, 0.7)" }, { boxShadow: "0 0 0 8px rgba(70, 95, 255, 0)" }],
    { duration: 900, iterations: 3 }
  );
}

function SectionHeader({
  label,
  expanded,
  hasErrors,
  onToggle,
}: {
  label: string;
  expanded: boolean;
  hasErrors: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 py-3 text-left"
    >
      <span className="flex items-center gap-2 text-theme-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}
        {hasErrors && (
          <>
            {" "}
            <span aria-hidden="true" className="size-1.5 rounded-full bg-error-500" />
            <span className="sr-only">has errors</span>
          </>
        )}
      </span>
      <ChevronDownIcon
        className={`size-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`}
      />
    </button>
  );
}

export default function BuilderSettings({
  builder,
  onClose,
}: {
  builder: BuilderManager;
  onClose: () => void;
}) {
  const node = builder.selectedKey
    ? builder.nodeByKey(builder.selectedKey)
    : undefined;
  const definition = node ? builder.elementById(node.elementId) : undefined;
  const blocked = node ? builder.isBlocked(node.key) : false;
  const missing = node !== undefined && definition === undefined;
  // A blocked or missing element has no fields to edit.
  const noFields = blocked || missing;
  const contentFields = definition?.settings ?? [];
  const styleFields = definition?.styleSettings ?? [];
  const fields = [...contentFields, ...styleFields, ...ADVANCED_FIELDS];
  const tabFields: Record<TabId, ElementSettingField[]> = {
    content: contentFields,
    style: styleFields,
    advanced: ADVANCED_FIELDS,
  };

  const [tab, setTab] = useState<TabId>("content");
  const [handledFocus, setHandledFocus] = useState(0);
  // The open sections of each tab. A new selection starts them again, also
  // when it selects an element that was selected before.
  const [opened, setOpened] = useState<{
    nodeKey?: string;
    tabs: Partial<Record<TabId, string[]>>;
  }>({ nodeKey: node?.key, tabs: {} });
  if (opened.nodeKey !== node?.key) setOpened({ nodeKey: node?.key, tabs: {} });

  // A request to show a setting opens the tab and the section that hold it, once.
  const focus = builder.focus;
  if (focus && focus.id !== handledFocus && node && focus.nodeKey === node.key) {
    setHandledFocus(focus.id);
    const focusTab = TABS.find(({ id }) => tabFields[id].some((field) => field.key === focus.settingKey))?.id;
    const focusField = focusTab && tabFields[focusTab].find((field) => field.key === focus.settingKey);
    if (focusTab && focusField) {
      setTab(focusTab);
      const map = (focusTab === "advanced" ? advancedSections : definition?.sections) ?? {};
      const keys = (opened.nodeKey === node.key ? opened.tabs[focusTab] : undefined) ?? Object.keys(map).slice(0, 1);
      const section = focusField.section;
      const open = section !== undefined && Object.hasOwn(map, section) && !keys.includes(section);
      setOpened({
        nodeKey: node.key,
        tabs: { ...(opened.nodeKey === node.key ? opened.tabs : {}), [focusTab]: open ? [...keys, section] : keys },
      });
    }
  }

  const stored = node ? builder.settingsFor(node.key) : {};
  const inherited = node ? builder.inheritedFor(node.key) : {};
  // A condition uses the normal values the active viewport resolves to.
  const values = { ...defaultValues(fields), ...(node ? builder.conditionValuesFor(node.key) : {}) };
  const hover = builder.hoverMode;
  const dark = builder.darkMode;
  const viewport = viewportById(builder.activeViewport) ?? VIEWPORTS[0];
  const shown = visibleFields(tabFields[tab], values);
  // A content field has one value for all viewports and no hover value.
  const editsViewport = tab !== "content";
  const hasModes = tab === "advanced" || (tab === "style" && shown.some((field) => field.hasHover));
  const hasDark = shown.some((field) => field.supportsDarkmode);

  const sectionMap = (tab === "advanced" ? advancedSections : definition?.sections) ?? {};
  const unsectioned = shown.filter(
    (field) => field.section === undefined || !Object.hasOwn(sectionMap, field.section)
  );
  const sections = Object.entries(sectionMap)
    .map(([key, label]) => ({
      key,
      label,
      fields: shown.filter((field) => field.section === key),
    }))
    .filter((section) => section.fields.length > 0);

  // The first section starts open, even while its fields are hidden.
  const openKeys = opened.tabs[tab] ?? Object.keys(sectionMap).slice(0, 1);

  function setOpenKeys(keys: string[]) {
    setOpened({ nodeKey: node?.key, tabs: { ...opened.tabs, [tab]: keys } });
  }

  function toggle(sectionKey: string) {
    setOpenKeys(
      openKeys.includes(sectionKey)
        ? openKeys.filter((key) => key !== sectionKey)
        : [...openKeys, sectionKey]
    );
  }

  // The value a field edits now: a light hover value, a dark value or a dark hover value.
  function tintOf(field: ElementSettingField): keyof typeof TINT_CLASSES | undefined {
    const hovered = hover && field.hasHover;
    const darked = dark && field.supportsDarkmode;
    if (hovered && darked) return "darkHover";
    if (darked) return "dark";
    return hovered ? "hover" : undefined;
  }

  const inheritedValue = (field: ElementSettingField) =>
    field.perViewport ? inherited[field.key] : undefined;
  // An inherited value shows as placeholders, not as the field's default.
  // A null value is a control that was emptied, so its default stays away.
  const storedValue = (field: ElementSettingField) => {
    const own = stored[field.key];
    if (own !== undefined) return own;
    return inheritedValue(field) === undefined ? field.default : undefined;
  };
  const errorOf = (field: ElementSettingField) =>
    validateControlValue(field, storedValue(field));

  function fieldRow(field: ElementSettingField) {
    if (!node) return null;
    const value = storedValue(field);
    const error = errorOf(field);
    const fromWider = inheritedValue(field);
    const label = field.label ?? field.key;
    const tint = tintOf(field);

    return (
      <div
        key={field.key}
        ref={focus?.nodeKey === node.key && focus.settingKey === field.key ? (element) => showFocus(element, focus.id) : undefined}
        data-hover-field={tint === "hover" ? "" : undefined}
        data-dark-field={tint === "dark" ? "" : undefined}
        data-dark-hover-field={tint === "darkHover" ? "" : undefined}
        className={`flex flex-col gap-1 ${tint ? TINT_CLASSES[tint] : ""}`}
      >
        <span className="flex items-center justify-between gap-2 text-theme-xs font-medium text-gray-700 dark:text-gray-400">
          <span className="flex items-center gap-1.5">
            {label}
            {field.perViewport && viewport.id !== DESKTOP && (
              <span data-viewport-icon={viewport.id} title={viewport.label} className="flex text-gray-400">
                <ViewportIconFor viewport={viewport} className="size-3.5" />
              </span>
            )}
            {(tint === "dark" || tint === "darkHover") && (
              <span data-dark-icon="" title="Dark mode value" className="flex text-violet-500">
                <MoonIcon className="size-3.5" />
              </span>
            )}
          </span>
          {field.perViewport && stored[field.key] !== undefined && (
            <button
              type="button"
              aria-label={`Reset ${label}`}
              title="Reset to the inherited value"
              onClick={() => builder.resetSetting(node.key, field.key)}
              className="flex size-5 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <ResetIcon className="size-3.5" />
            </button>
          )}
        </span>

        <SettingControl
          field={fromWider === undefined ? field : { ...field, default: undefined }}
          value={value}
          inherited={fromWider}
          dependencyValues={dependencyValuesFor(field, values)}
          loadOptions={(args) =>
            loadSettingOptions(node.elementId, field.key, args)
          }
          onChange={(next) =>
            builder.setSetting(node.key, field.key, next)
          }
        />

        {field.ignoreViewport && (
          <span className="text-theme-xs text-gray-500 dark:text-gray-400">Applies to all viewports</span>
        )}

        {error ? (
          <span className="text-theme-xs text-error-500">{error}</span>
        ) : field.description ? (
          <span className="text-theme-xs text-gray-500 dark:text-gray-400">
            {field.description}
          </span>
        ) : null}
      </div>
    );
  }

  // Covers the elements panel rather than sitting beside it, so the canvas keeps
  // its full width while an element is selected. Only the settings scroll.
  return (
    <aside className="absolute inset-0 z-20 flex flex-col bg-white dark:bg-gray-900">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
        <span className="truncate text-theme-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {node ? builder.labelFor(node.elementId) : "Settings"}
        </span>

        <button
          type="button"
          aria-label="Close settings"
          onClick={onClose}
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>

      {node && !noFields && (
        <div
          role="tablist"
          className="flex shrink-0 border-b border-gray-200 px-2 dark:border-gray-800"
        >
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px flex-1 border-b-2 px-3 py-2 text-theme-xs font-medium ${
                tab === id
                  ? "border-brand-500 text-gray-900 dark:border-white dark:text-white"
                  : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* The hover mode holds across tabs, but only the tabs with a hover value show its toggle. */}
      {node && !noFields && editsViewport && (
        <div className="flex shrink-0 flex-col gap-2 px-4 pt-3">
          {hasModes && (
            <div role="group" aria-label="State" className="flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/5">
              {[
                { label: "Normal", on: false },
                { label: "Hover", on: true },
              ].map((mode) => (
                <button
                  key={mode.label}
                  type="button"
                  aria-pressed={hover === mode.on}
                  onClick={() => builder.setHoverMode(mode.on)}
                  className={`flex-1 rounded-md px-3 py-1 text-theme-xs font-medium ${
                    hover === mode.on
                      ? mode.on
                        ? "bg-blue-500 text-white shadow-theme-xs"
                        : "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white"
                      : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}
          <p className="flex items-center gap-2 text-theme-xs text-gray-500 dark:text-gray-400">
            <ViewportIconFor viewport={viewport} className="size-4 shrink-0" />
            {["Editing", dark && hasDark && "dark", hover && hasModes && "hover"].filter(Boolean).join(" ")}: {viewport.label} ({widthLabel(viewport)})
          </p>
        </div>
      )}

      {node && !noFields && sections.length > 0 && (
        <div className="flex shrink-0 justify-end px-4 py-1">
          <button
            type="button"
            aria-label="Collapse all"
            title="Collapse all"
            onClick={() => setOpenKeys([])}
            disabled={!sections.some((section) => openKeys.includes(section.key))}
            className="flex size-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <CollapseAllIcon className="size-4" />
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!node ? (
          <p className="px-4 py-4 text-theme-xs text-gray-500 dark:text-gray-400">
            Select an element to edit its settings.
          </p>
        ) : missing ? (
          <p className="px-4 py-4 text-theme-xs text-gray-500 dark:text-gray-400">
            This element is missing from the registry.
          </p>
        ) : blocked ? (
          <p className="px-4 py-4 text-theme-xs text-gray-500 dark:text-gray-400">
            Your role cannot edit this element.
          </p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-4 text-theme-xs text-gray-500 dark:text-gray-400">
            No {tab} settings for this element.
          </p>
        ) : (
          <div className={`flex flex-col px-4 ${sections.length > 0 ? "" : "pt-4"}`}>
            {unsectioned.length > 0 && (
              <div className="flex flex-col gap-4 pb-4">{unsectioned.map(fieldRow)}</div>
            )}

            {sections.map((section) => {
              const expanded = openKeys.includes(section.key);
              return (
                <section
                  key={section.key}
                  className="border-t border-gray-200 first:border-t-0 dark:border-gray-800"
                >
                  <SectionHeader
                    label={section.label}
                    expanded={expanded}
                    hasErrors={!expanded && section.fields.some(errorOf)}
                    onToggle={() => toggle(section.key)}
                  />
                  {expanded && (
                    <div className="flex flex-col gap-4 pb-4">
                      {section.fields.map(fieldRow)}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
