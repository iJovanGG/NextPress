import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import { DESKTOP } from "../viewports";

const MOBILE = "mobile";

export type ContainerLayout = "flex" | "grid";

// Style values by viewport id, then by setting key.
export type StructureStyles = Record<string, SettingsValues>;

// What the structure picker writes into a container, in one step.
export interface ContainerStructure {
  label: string;
  layout: ContainerLayout;
  styles: StructureStyles;
  // One child container for each entry, with its style values.
  children: StructureStyles[];
}

const percent = (size: number) => ({ size, unit: "%" });

function flexRow(widths: number[]): ContainerStructure {
  return {
    label: widths.map(Math.trunc).join(" / "),
    layout: "flex",
    styles: { [DESKTOP]: { flexDirection: "row" }, [MOBILE]: { flexDirection: "column" } },
    children: widths.map((width) => ({ [DESKTOP]: { width: percent(width) }, [MOBILE]: { width: percent(100) } })),
  };
}

function grid(columns: number, rows: number): ContainerStructure {
  return {
    label: `${columns} × ${rows}`,
    layout: "grid",
    styles: { [DESKTOP]: { gridColumns: columns, gridRows: rows }, [MOBILE]: { gridColumns: 1 } },
    children: [],
  };
}

export const FLEX_STRUCTURES: ContainerStructure[] = [
  { label: "1", layout: "flex", styles: { [DESKTOP]: { flexDirection: "column" } }, children: [] },
  flexRow([50, 50]),
  flexRow([33.33, 33.33, 33.33]),
  flexRow([25, 25, 25, 25]),
  flexRow([33.33, 66.66]),
  flexRow([66.66, 33.33]),
  flexRow([25, 50, 25]),
  { label: "2 rows", layout: "flex", styles: { [DESKTOP]: { flexDirection: "column" } }, children: [{}, {}] },
];

export const GRID_STRUCTURES: ContainerStructure[] = [
  grid(2, 1),
  grid(3, 1),
  grid(4, 1),
  grid(2, 2),
  grid(3, 2),
  grid(4, 2),
];
