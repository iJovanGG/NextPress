// A text field and the rich-text editor keep their own undo.
export const TEXT_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function hasModal(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

export function isInTextField(event: KeyboardEvent): boolean {
  return event.target instanceof Element && event.target.closest(TEXT_FIELD) !== null;
}

// Ctrl or Cmd plus the letter, with no Alt and no Shift.
export function isModifierLetter(event: KeyboardEvent, letter: string): boolean {
  const withModifier = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
  return withModifier && event.key.toLowerCase() === letter;
}
