import { useCallback, useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import { hasModal, isInTextField, isModifierLetter } from "./keyEvents";

const SEARCH_CHARACTER = /^[\p{L}\p{N} ]$/u;

function isSearchCharacter(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return SEARCH_CHARACTER.test(event.key);
}

// Ctrl+E opens the element catalog. Ctrl+F opens it and focuses its search.
// When the catalog is open and no text field has focus, a typed character goes to the search.
export function useCatalogShortcuts({
  open,
  setOpen,
  searchRef,
  onReveal,
}: {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  searchRef: RefObject<HTMLInputElement | null>;
  // Called by Ctrl+E and Ctrl+F, so the caller can remove what covers the catalog.
  onReveal: () => void;
}) {
  // Set when the search does not exist yet because the catalog is closed.
  const focusOnOpen = useRef(false);

  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    searchRef.current?.focus();
  }, [open, searchRef]);

  const focusSearch = useCallback(() => {
    if (searchRef.current) {
      searchRef.current.focus();
      return;
    }
    focusOnOpen.current = true;
    setOpen(true);
  }, [searchRef, setOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (hasModal()) return;

      if (isModifierLetter(event, "e")) {
        event.preventDefault();
        onReveal();
        setOpen(true);
      } else if (isModifierLetter(event, "f")) {
        event.preventDefault();
        onReveal();
        focusSearch();
      } else if (open && isSearchCharacter(event) && !isInTextField(event)) {
        searchRef.current?.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen, searchRef, onReveal, focusSearch]);

  // The same as Ctrl+F, for a button.
  return useCallback(() => {
    onReveal();
    focusSearch();
  }, [onReveal, focusSearch]);
}
