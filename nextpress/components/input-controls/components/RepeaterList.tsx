"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { useId, useState, type ComponentType } from "react";
import {
  DndContext,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { CloseIcon, ChevronDownIcon } from "NextPress/cpanel-components/icons";
import {
  controlHook,
  repeaterItemTitle,
  type ControlConfig,
  type RepeaterControlConfig,
  type RepeaterSubField,
} from "../types";

// The list of a repeater: its rows, their order and its sub-fields. The caller says how each sub-field renders and checks, so this file imports no control.
type Item = Record<string, unknown>;

// What renders and checks the item of one sub-field.
export interface RepeaterItemControl {
  component: ComponentType<ControlConfig>;
  validate(value: unknown): string | undefined;
}

export type RepeaterItemControls = Record<string, RepeaterItemControl>;

// A stable identity for React keys and drag, kept in state only -- it is never
// part of the stored value.
interface Row {
  id: number;
  item: Item;
}

let nextId = 0;

function toRows(items: Item[]): Row[] {
  return items.map((item) => ({ id: nextId++, item }));
}

// Drops a value-less key, so a sub-field with no value is left out of its
// item, matching how a top-level field with no value is left out of settings.
function withoutUndefined(item: Item): Item {
  return Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined));
}

function emptyItem(fields: RepeaterSubField[]): Item {
  return withoutUndefined(Object.fromEntries(fields.map((field) => [field.key, field.default])));
}

export default function RepeaterList({
  name,
  id,
  value,
  default: fallback,
  disabled,
  styleType,
  fields,
  itemTitle,
  maxItems,
  itemControls,
  onChange,
}: RepeaterControlConfig & { itemControls: RepeaterItemControls }) {
  // Seeded once: the stable ids live here, not in the value, so a later prop
  // value (an edit this same control just sent up) must not re-seed them.
  const [rows, setRows] = useState<Row[]>(() => toRows((value ?? fallback) ?? []));
  const [open, setOpen] = useState<Set<number>>(new Set());
  const baseId = useId();

  function commit(nextRows: Row[]) {
    setRows(nextRows);
    const items = nextRows.map((row) => row.item);
    onChange(items.length === 0 ? emptiedValue({ type: "repeater" }, fallback) : items);
  }

  function toggle(rowId: number) {
    setOpen((current) => {
      const openRows = new Set(current);
      if (openRows.has(rowId)) openRows.delete(rowId);
      else openRows.add(rowId);
      return openRows;
    });
  }

  function addItem() {
    const row = { id: nextId++, item: emptyItem(fields) };
    setOpen((current) => new Set(current).add(row.id));
    commit([...rows, row]);
  }

  function duplicateItem(rowId: number) {
    const index = rows.findIndex((row) => row.id === rowId);
    if (index === -1) return;

    const copy = { id: nextId++, item: structuredClone(rows[index].item) };
    setOpen((current) => new Set(current).add(copy.id));
    commit([...rows.slice(0, index + 1), copy, ...rows.slice(index + 1)]);
  }

  function deleteItem(rowId: number) {
    commit(rows.filter((row) => row.id !== rowId));
  }

  function moveItem(fromId: number, toId: number) {
    const from = rows.findIndex((row) => row.id === fromId);
    const to = rows.findIndex((row) => row.id === toId);
    if (from === -1 || to === -1 || from === to) return;

    const reordered = rows.slice();
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    commit(reordered);
  }

  function setSubField(rowId: number, key: string, subValue: unknown) {
    commit(
      rows.map((row) =>
        row.id === rowId
          ? { ...row, item: withoutUndefined({ ...row.item, [key]: subValue }) }
          : row
      )
    );
  }

  const atMax = maxItems !== undefined && rows.length >= maxItems;

  // Mouse only, matching the ticket: no keyboard drag. 5px keeps a plain
  // click on the title from being read as a drag.
  const dragSensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    moveItem(Number(active.id), Number(over.id));
  };

  return (
    <div id={id} className={controlHook(styleType, "repeater")}>
      <input
        type="hidden"
        name={name}
        value={jsonFieldValue({ type: "repeater" }, rows.length === 0 ? undefined : rows.map((row) => row.item))}
      />

      <DndContext sensors={dragSensors} collisionDetection={pointerWithin} onDragEnd={onDragEnd}>
        <div className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <RepeaterRow
              key={row.id}
              row={row}
              index={index}
              expanded={open.has(row.id)}
              title={repeaterItemTitle(itemTitle, row.item, index + 1)}
              rowDomId={`${baseId}-${row.id}`}
              name={name}
              fields={fields}
              itemControls={itemControls}
              styleType={styleType}
              disabled={disabled}
              atMax={atMax}
              onToggle={() => toggle(row.id)}
              onDuplicate={() => duplicateItem(row.id)}
              onDelete={() => deleteItem(row.id)}
              onSubFieldChange={(key, subFieldValue) => setSubField(row.id, key, subFieldValue)}
            />
          ))}
        </div>
      </DndContext>

      <button
        type="button"
        disabled={disabled || atMax}
        onClick={addItem}
        className="mt-2 rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
      >
        New item
      </button>
    </div>
  );
}

function RepeaterRow({
  row,
  index,
  expanded,
  title,
  rowDomId,
  name,
  fields,
  itemControls,
  styleType,
  disabled,
  atMax,
  onToggle,
  onDuplicate,
  onDelete,
  onSubFieldChange,
}: {
  row: Row;
  index: number;
  expanded: boolean;
  title: string;
  rowDomId: string;
  name: string;
  fields: RepeaterSubField[];
  itemControls: RepeaterItemControls;
  styleType: RepeaterControlConfig["styleType"];
  disabled: RepeaterControlConfig["disabled"];
  atMax: boolean;
  onToggle: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSubFieldChange: (key: string, value: unknown) => void;
}) {
  const dragId = String(row.id);
  // Droppable on the whole row, so dropping anywhere on a neighbor reorders
  // to its position; draggable from the title button, which doubles as the
  // open/close toggle and the drag handle.
  const { setNodeRef: setDropRef } = useDroppable({ id: dragId });
  const { setNodeRef: setDragRef, listeners, attributes, isDragging, transform } = useDraggable({ id: dragId });

  const error = fields.some((field) => itemControls[field.key].validate(row.item[field.key]));

  return (
    <div
      ref={setDropRef}
      data-repeater-row
      // Follows the pointer during the drag; dnd-kit leaves the element in
      // place otherwise, so the row would not move until the drop commits.
      style={{ transform: CSS.Translate.toString(transform), zIndex: isDragging ? 1 : undefined }}
      className={`rounded-lg border border-gray-200 dark:border-gray-700 ${isDragging ? "relative opacity-50" : ""}`}
    >
      <div className="flex items-center gap-1 p-1">
        <button
          ref={setDragRef}
          {...attributes}
          {...listeners}
          type="button"
          aria-expanded={expanded}
          aria-controls={rowDomId}
          disabled={disabled}
          onClick={onToggle}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onToggle();
          }}
          className="flex flex-1 touch-none items-center gap-1 rounded px-2 py-1 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed cursor-grab active:cursor-grabbing dark:text-gray-300 dark:hover:bg-white/5"
        >
          {!expanded && error && (
            <>
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-error-500" />
              <span className="sr-only">has errors</span>
            </>
          )}
          <ChevronDownIcon
            className={`size-3.5 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`}
          />
          {title}
        </button>

        <button
          type="button"
          aria-label={`Duplicate ${title}`}
          disabled={disabled || atMax}
          onClick={onDuplicate}
          className="flex size-6 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
            <path d="M4 1h7l3 3v7a1 1 0 0 1-1 1H9v1a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h1V2a1 1 0 0 1 1-1zm1 3h5V3H5zm-2 2v8h6V6z" />
          </svg>
        </button>

        <button
          type="button"
          aria-label={`Delete ${title}`}
          disabled={disabled}
          onClick={onDelete}
          className="flex size-6 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>

      {expanded && (
        <div id={rowDomId} className="flex flex-col gap-3 border-t border-gray-200 p-3 dark:border-gray-700">
          {fields.map((field) => {
            // React reads a spread "key" as the element key, so it stays out of the props.
            const { key: fieldKey, ...fieldProps } = field;
            const subValue = row.item[fieldKey];
            const fieldError = itemControls[fieldKey].validate(subValue);
            const ItemControl = itemControls[fieldKey].component;
            const fieldId = `${rowDomId}-${fieldKey}`;
            const config = {
              ...fieldProps,
              name: `${name}[${index}][${fieldKey}]`,
              id: fieldId,
              styleType,
              disabled,
              value: subValue,
              onChange: (subFieldValue: unknown) => onSubFieldChange(fieldKey, subFieldValue),
            } as ControlConfig;

            return (
              <div key={field.key} className="flex flex-col gap-1">
                <label
                  htmlFor={fieldId}
                  className="text-theme-xs font-medium text-gray-700 dark:text-gray-400"
                >
                  {field.label ?? field.key}
                </label>

                <ItemControl {...config} />

                {fieldError ? (
                  <span className="text-theme-xs text-error-500">{fieldError}</span>
                ) : field.description ? (
                  <span className="text-theme-xs text-gray-500 dark:text-gray-400">
                    {field.description}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
