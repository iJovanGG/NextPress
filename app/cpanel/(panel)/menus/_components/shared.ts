import type { MenuSourceItem } from "../menuEditorTypes";
import { inputClasses } from "NextPress/components/input-controls/types";

// Pixels per nesting level, both for display and for reading a drag's depth.
export const INDENT = 32;
export const END_ZONE = "menu-end";

export const FIELD = inputClasses("regular");

export type DragData =
  | { kind: "source"; item: MenuSourceItem }
  | { kind: "entry"; depth: number; label: string };
