"use client";

import { storedField } from "NextPress/forms/shared/storedFields";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import FieldView from "../FieldView";
import type { EditedField } from "../fieldOperations";
import { fieldSpanClasses } from "../../shared/fieldWidths";
import { fieldHas, type StoredFormField } from "../../shared/formTypes";
import { CONTAINER_SIZES, containerSizeById } from "../../shared/containerSizes";
import { beforeSlotId, END_SLOT_ID, type DragPayload } from "./dragPayload";

const noop = () => {};

function hiddenValue(field: StoredFormField): string {
  const { default: value } = field.control;
  if (typeof value === "string" && value !== "") return value;
  return "no value";
}

export default function FormCanvas({
  fields,
  sizeId,
  selectedKey,
  botDetection,
  onSelect,
  onMove,
  onDuplicate,
  onRemove,
}: {
  fields: EditedField[];
  sizeId: string;
  selectedKey: string | undefined;
  // Shows where the widget goes. It shows also when the site has no keys yet.
  botDetection: boolean;
  onSelect: (key: string) => void;
  onMove: (key: string, slot: number) => void;
  onDuplicate: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  const size = containerSizeById(sizeId) ?? CONTAINER_SIZES[0];

  return (
    // The canvas is as wide as the size, so the container queries of the fields
    // show the layout there.
    <div style={{ maxWidth: size.maxWidth }} className="@container mx-auto w-full">
      <div className="grid grid-cols-10 gap-3">
        {fields.map((field) => (
          <CanvasField
            key={field.key}
            field={field}
            selected={field.key === selectedKey}
            onSelect={() => onSelect(field.key)}
            onMove={(slot) => onMove(field.key, slot)}
            onDuplicate={() => onDuplicate(field.key)}
            onRemove={() => onRemove(field.key)}
          />
        ))}
        {botDetection && <BotDetectionPlaceholder />}
        <EndZone empty={fields.length === 0} />
      </div>
    </div>
  );
}

// The live widget would start a challenge in the builder, so the canvas shows its place only.
function BotDetectionPlaceholder() {
  return (
    <div className="col-span-10 rounded-lg bg-gray-100 px-4 py-5 text-center text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400">
      Bot detection
    </div>
  );
}

function EndZone({ empty }: { empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: END_SLOT_ID });

  return (
    <div
      ref={setNodeRef}
      className={`col-span-10 flex items-center justify-center rounded-lg border border-dashed text-sm text-gray-500 ${
        empty ? "min-h-40" : "min-h-16"
      } ${isOver ? "border-brand-400" : "border-gray-300 dark:border-gray-700"}`}
    >
      {empty ? "Drag a field here" : "Drop here to add at the end"}
    </div>
  );
}

function CanvasField({
  field,
  selected,
  onSelect,
  onMove,
  onDuplicate,
  onRemove,
}: {
  field: EditedField;
  selected: boolean;
  onSelect: () => void;
  onMove: (slot: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const drag = useDraggable({
    id: `field:${field.key}`,
    data: { label: field.label ?? field.control.name, drop: onMove } satisfies DragPayload,
  });
  const drop = useDroppable({ id: beforeSlotId(field.key) });

  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      {...drag.attributes}
      {...drag.listeners}
      onClick={onSelect}
      className={`${fieldSpanClasses(field.widths)} relative min-w-0 cursor-grab rounded-lg border bg-white p-4 active:cursor-grabbing dark:bg-gray-900 ${
        selected ? "border-brand-500" : "border-gray-200 hover:border-gray-300 dark:border-gray-800"
      } ${drop.isOver && !drag.isDragging ? "border-l-4 border-l-brand-400" : ""} ${
        drag.isDragging ? "opacity-40" : ""
      }`}
    >
      {selected && (
        <div className="absolute -top-3 right-3 flex items-center gap-1 rounded bg-brand-500 px-1 py-0.5 text-white">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDuplicate();
            }}
            className="cursor-pointer rounded px-1.5 text-theme-xs hover:bg-brand-600"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className="cursor-pointer rounded px-1.5 text-theme-xs hover:bg-brand-600"
          >
            Delete
          </button>
        </div>
      )}

      {fieldHas(field.control.type, "label") ? (
        <FieldView field={storedField(field)} id={`canvas-${field.key}`} value={field.control.default} onChange={noop} inert />
      ) : (
        <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
          Hidden field {field.control.name}: {hiddenValue(field)}
        </span>
      )}
    </div>
  );
}
