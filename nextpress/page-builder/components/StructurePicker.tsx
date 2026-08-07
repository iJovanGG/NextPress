"use client";

import { useState, type ReactNode } from "react";
import { CloseIcon, FlexboxIcon, GridIcon } from "NextPress/cpanel-components/icons";
import { DESKTOP } from "../viewports";
import {
  FLEX_STRUCTURES,
  GRID_STRUCTURES,
  type ContainerLayout,
  type ContainerStructure,
} from "../elements/containerStructures";

const TYPES: { value: ContainerLayout; label: string; Icon: typeof GridIcon }[] = [
  { value: "flex", label: "Flexbox", Icon: FlexboxIcon },
  { value: "grid", label: "Grid", Icon: GridIcon },
];

const CELL = "rounded-sm bg-gray-300 dark:bg-gray-600";

function FlexPreview({ structure }: { structure: ContainerStructure }) {
  const row = structure.styles[DESKTOP]?.flexDirection === "row";
  const widths = structure.children.map((child) => (child[DESKTOP]?.width as { size?: number } | undefined)?.size ?? 1);
  return (
    <div className={`flex h-full w-full gap-1 ${row ? "flex-row" : "flex-col"}`}>
      {(widths.length === 0 ? [1] : widths).map((width, index) => (
        <div key={index} className={CELL} style={{ flex: `${width} 1 0` }} />
      ))}
    </div>
  );
}

function GridPreview({ structure }: { structure: ContainerStructure }) {
  const columns = Number(structure.styles[DESKTOP]?.gridColumns);
  const rows = Number(structure.styles[DESKTOP]?.gridRows);
  return (
    <div
      className="grid h-full w-full gap-1"
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {Array.from({ length: columns * rows }, (_, index) => (
        <div key={index} className={CELL} />
      ))}
    </div>
  );
}

function StructureButton({
  structure,
  onPick,
  children,
}: {
  structure: ContainerStructure;
  onPick: (structure: ContainerStructure) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={structure.label}
      title={structure.label}
      onClick={() => onPick(structure)}
      className="h-10 w-16 shrink-0 rounded border border-gray-200 p-1.5 hover:border-brand-500 dark:border-gray-700"
    >
      {children}
    </button>
  );
}

// Shown in a container that was just placed. A click inside does not select the container.
export default function StructurePicker({
  onType,
  onPick,
  onClose,
}: {
  onType: (type: ContainerLayout) => void;
  onPick: (structure: ContainerStructure) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<ContainerLayout>();
  const choose = (value: ContainerLayout) => {
    setType(value);
    onType(value);
  };

  return (
    <div
      data-builder-ui=""
      data-wrapper-placeholder=""
      onClick={(event) => event.stopPropagation()}
      className="relative col-span-full row-span-full flex w-full min-w-0 flex-col items-center gap-3 rounded border border-dashed border-gray-300 px-2 py-4 dark:border-gray-700"
    >
      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={onClose}
        className="absolute top-1.5 right-1.5 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <CloseIcon className="size-4" />
      </button>

      {type === undefined ? (
        <>
          <p className="text-xs text-gray-500 dark:text-gray-400">Choose a layout</p>
          <div className="flex gap-2">
            {TYPES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => choose(value)}
                className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:border-brand-500 hover:text-brand-500 dark:border-gray-700 dark:text-gray-300"
              >
                <Icon className="size-8" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div role="group" aria-label="Layout" className="flex rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
            {TYPES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={value === type}
                onClick={() => choose(value)}
                className={`rounded-md p-1 ${
                  value === type
                    ? "bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
                    : "text-gray-500 hover:text-gray-700 dark:text-gray-400"
                }`}
              >
                <Icon className="size-5" />
              </button>
            ))}
          </div>
          <div className="flex max-w-full flex-wrap justify-center gap-2">
            {type === "grid"
              ? GRID_STRUCTURES.map((structure) => (
                <StructureButton key={structure.label} structure={structure} onPick={onPick}>
                  <GridPreview structure={structure} />
                </StructureButton>
              ))
              : FLEX_STRUCTURES.map((structure) => (
                <StructureButton key={structure.label} structure={structure} onPick={onPick}>
                  <FlexPreview structure={structure} />
                </StructureButton>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
