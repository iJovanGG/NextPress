// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useModifierShortcut } from "NextPress/page-builder/hooks/useModifierShortcut";

function Harness({ onPress, modal = false }: { onPress: () => void; modal?: boolean }) {
  useModifierShortcut("g", onPress);
  return (
    <>
      <input aria-label="Field" />
      <div contentEditable aria-label="Editor" />
      <input aria-label="Search" data-builder-shortcuts="" />
      {modal && <div role="dialog" aria-modal="true" />}
    </>
  );
}

afterEach(cleanup);

function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body) {
  let notPrevented = true;
  act(() => {
    notPrevented = fireEvent.keyDown(target, { key, ...init });
  });
  return !notPrevented;
}

const pressOn = (target: Element) => press("g", { ctrlKey: true }, target);

test("Ctrl+G calls onPress and blocks the browser default", () => {
  const onPress = vi.fn();
  render(<Harness onPress={onPress} />);

  expect(press("g", { ctrlKey: true })).toBe(true);
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("Cmd+G calls onPress too", () => {
  const onPress = vi.fn();
  render(<Harness onPress={onPress} />);

  press("g", { metaKey: true });

  expect(onPress).toHaveBeenCalledTimes(1);
});

test("G alone, Ctrl+Shift+G, or Ctrl with another letter does nothing", () => {
  const onPress = vi.fn();
  render(<Harness onPress={onPress} />);

  press("g");
  press("g", { ctrlKey: true, shiftKey: true });
  press("d", { ctrlKey: true });

  expect(onPress).not.toHaveBeenCalled();
});

test("Ctrl+G in a text field or the rich-text editor does nothing and blocks the browser default", () => {
  const onPress = vi.fn();
  const { getByLabelText } = render(<Harness onPress={onPress} />);

  const inField = pressOn(getByLabelText("Field"));
  const inEditor = pressOn(getByLabelText("Editor"));

  expect(inField).toBe(true);
  expect(inEditor).toBe(true);
  expect(onPress).not.toHaveBeenCalled();
});

test("Ctrl+G in a field marked for builder shortcuts calls onPress", () => {
  const onPress = vi.fn();
  const { getByLabelText } = render(<Harness onPress={onPress} />);

  expect(pressOn(getByLabelText("Search"))).toBe(true);
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("Ctrl+G does nothing while a modal is open", () => {
  const onPress = vi.fn();
  render(<Harness onPress={onPress} modal />);

  press("g", { ctrlKey: true });

  expect(onPress).not.toHaveBeenCalled();
});
