import { useEffect } from "react";
import { hasModal, isInTextField, isModifierLetter } from "./keyEvents";

// A text field with this attribute, such as the catalog search, keeps the builder shortcuts.
const SHORTCUT_FIELD = "[data-builder-shortcuts]";

function isInEditField(event: KeyboardEvent): boolean {
  const inShortcutField = event.target instanceof Element && event.target.closest(SHORTCUT_FIELD) !== null;
  return isInTextField(event) && !inShortcutField;
}

// Ctrl or Cmd plus the letter calls onPress, except while a modal is open.
// In a text field the key does nothing, and the browser action stays blocked.
export function useModifierShortcut(letter: string, onPress: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (hasModal() || !isModifierLetter(event, letter)) return;
      event.preventDefault();
      if (isInEditField(event)) return;
      onPress();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [letter, onPress]);
}
