"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { useBuilderExitGuard, useExitLinkGuard } from "NextPress/page-builder/exitGuard";
import ContainerWidthMenu from "./ContainerWidthMenu";
import { WIDEST_SIZE } from "../../shared/containerSizes";
import type { StoredForm } from "NextPress/db/queries/forms";
import type { SaveFormInput, SaveFormResult } from "../../shared/saveFormTypes";
import { botDetectionOn } from "../../shared/formOptions";
import {
  changeField,
  changeControl,
  changeLabel,
  changeOptions,
  createField,
  duplicateField,
  fieldNameProblem,
  insertField,
  moveField,
  removeField,
  markSaved,
  toEditedFields,
  toFormFields,
} from "../fieldOperations";
import type { FormCatalogEntry } from "../formCatalog";
import type { StoredFormField } from "../../shared/formTypes";
import CatalogPanel from "./CatalogPanel";
import { slotOf, type DragPayload } from "./dragPayload";
import FieldSettings from "./FieldSettings";
import FormCanvas from "./FormCanvas";
import FormMailLinks from "./FormMailLinks";
import FormSettings, { type FormSettingsValues } from "./FormSettings";

type Tab = "add" | "field" | "form";

const TABS: { id: Tab; label: string }[] = [
  { id: "add", label: "Add" },
  { id: "field", label: "Field" },
  { id: "form", label: "Form" },
];

// pointerWithin first: a pointer between two fields falls back to the nearest.
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  return within.length > 0 ? within : closestCenter(args);
};

type EditedForm = Pick<StoredForm, "title" | "name" | "submitLabel" | "fields" | "options">;

function snapshot(form: EditedForm): string {
  const { title, name, submitLabel, fields, options } = form;
  return JSON.stringify({ title, name, submitLabel, fields, options });
}

export default function FormBuilder({
  form,
  save,
  botDetectionAvailable,
}: {
  form: EditedForm & Pick<StoredForm, "id">;
  save: (input: SaveFormInput) => Promise<SaveFormResult>;
  // Both Turnstile keys are set on the server.
  botDetectionAvailable: boolean;
}) {
  const { setDirty } = useBuilderExitGuard();
  const guardLinks = useExitLinkGuard();
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const [settings, setSettings] = useState<FormSettingsValues>(() => {
    const { title, name, submitLabel, options } = form;
    return { title, name, submitLabel, options };
  });
  const [fields, setFields] = useState(() => toEditedFields(form.fields));
  const [selectedKey, setSelectedKey] = useState<string>();
  const [tab, setTab] = useState<Tab>("add");
  const [sizeId, setSizeId] = useState(WIDEST_SIZE);
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshot(form));
  const [savedOptions, setSavedOptions] = useState(form.options);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [dragLabel, setDragLabel] = useState<string>();
  const [pending, startTransition] = useTransition();

  const { title } = settings;
  const dirty = snapshot({ ...settings, fields: toFormFields(fields) }) !== savedSnapshot;
  const selected = fields.find((field) => field.key === selectedKey);

  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  function select(key: string) {
    setSelectedKey(key);
    setTab("field");
  }

  function addField(entry: FormCatalogEntry, slot: number) {
    const field = createField(fields, entry);
    setFields(insertField(fields, field, slot));
    select(field.key);
  }

  function removeSelected(key: string) {
    setFields(removeField(fields, key));
    if (key !== selectedKey) return;
    setSelectedKey(undefined);
    setTab("add");
  }

  function changeSelected(patch: Partial<StoredFormField>) {
    if (selectedKey) setFields(changeField(fields, selectedKey, patch));
  }

  function onDragStart(event: DragStartEvent) {
    const payload = event.active.data.current as DragPayload | undefined;
    setDragLabel(payload?.label);
  }

  function onDragEnd(event: DragEndEvent) {
    setDragLabel(undefined);
    if (!event.over) return;

    const slot = slotOf(String(event.over.id), fields.map((field) => field.key));
    const payload = event.active.data.current as DragPayload | undefined;
    if (slot !== undefined) payload?.drop(slot);
  }

  function saveForm() {
    startTransition(async () => {
      const result = await save({ id: form.id, ...settings, fields: toFormFields(fields) });
      if (!result.ok) {
        setMessage({ text: result.error, error: true });
        return;
      }
      // The server trims the title, the name and the submit label.
      const { title: savedTitle, name, submitLabel } = result.form;
      const saved = { ...settings, title: savedTitle, name, submitLabel };
      setSettings(saved);
      // The values that were sent, not the stored copy: jsonb returns the keys in its own order.
      setSavedSnapshot(snapshot({ ...saved, fields: toFormFields(fields) }));
      const sentKeys = new Set(fields.map((field) => field.key));
      setFields((current) => markSaved(current, sentKeys));
      setSavedOptions(saved.options);
      setMessage({ text: "Saved", error: false });
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className="flex items-center gap-4 border-b border-gray-200 bg-white py-2 pr-4 pl-3 dark:border-gray-800 dark:bg-gray-900"
      >
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-800 dark:text-white/90">
          {title || "Untitled form"}
        </h1>
        {message && (
          <span
            role="status"
            className={`max-w-md truncate text-sm ${
              message.error ? "text-error-600 dark:text-error-400" : "text-gray-500 dark:text-gray-400"
            }`}
            title={message.text}
          >
            {message.text}
          </span>
        )}
        <ContainerWidthMenu active={sizeId} onChoose={setSizeId} />
        <PrimaryAdminButton onClick={saveForm} disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save"}
        </PrimaryAdminButton>
      </header>

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragLabel(undefined)}
      >
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-80 shrink-0 flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div role="tablist" className="grid grid-cols-3 border-b border-gray-200 dark:border-gray-800">
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`cursor-pointer px-3 py-2 text-sm font-medium ${
                    tab === id
                      ? "border-b-2 border-brand-500 text-brand-500"
                      : "text-gray-500 hover:text-gray-700 dark:text-gray-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === "add" && <CatalogPanel onAdd={addField} />}

              {tab === "field" &&
                (selected ? (
                  <FieldSettings
                    key={selected.key}
                    field={selected}
                    nameError={fieldNameProblem(fields, selected.key)}
                    onLabel={(label) => setFields(changeLabel(fields, selected.key, label))}
                    onChange={changeSelected}
                    onControl={(patch) => setFields(changeControl(fields, selected.key, patch))}
                    onOptions={(options) => setFields(changeOptions(fields, selected.key, options))}
                  />
                ) : (
                  <p className="p-4 text-sm text-gray-500 dark:text-gray-400">Select a field to edit it.</p>
                ))}

              {tab === "form" && (
                <>
                  <FormSettings
                    values={settings}
                    fields={fields}
                    botDetectionAvailable={botDetectionAvailable}
                    onChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
                    onOptions={(patch) =>
                      setSettings((current) => ({ ...current, options: { ...current.options, ...patch } }))
                    }
                  />
                  <div onClickCapture={guardLinks}>
                    <FormMailLinks formId={form.id} options={savedOptions} />
                  </div>
                </>
              )}
            </div>
          </aside>

          <main className="min-w-0 flex-1 overflow-y-auto bg-gray-50 p-6 dark:bg-gray-950">
            <FormCanvas
              fields={fields}
              sizeId={sizeId}
              selectedKey={selectedKey}
              botDetection={botDetectionOn(settings.options)}
              onSelect={select}
              onMove={(key, slot) => setFields(moveField(fields, key, slot))}
              onDuplicate={(key) => setFields(duplicateField(fields, key))}
              onRemove={removeSelected}
            />
          </main>
        </div>

        <DragOverlay dropAnimation={null}>
          {dragLabel !== undefined && (
            <div className="rounded-lg border border-brand-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-theme-md dark:bg-gray-900 dark:text-white/90">
              {dragLabel || "Field"}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
