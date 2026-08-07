// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import SvgControl from "NextPress/components/input-controls/components/SvgControl";
import type { SvgControlConfig } from "NextPress/components/input-controls/types";

afterEach(cleanup);

// The editor measures text after an edit, and jsdom has no layout.
beforeAll(() => {
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const UNSAFE = '<svg viewBox="0 0 4 4" onload="steal()"><script>steal()</script><path d="M0 0"/></svg>';

function editor() {
  const onChange = vi.fn();
  const props: SvgControlConfig = { type: "svg", name: "code", value: undefined, onChange };
  const result = render(<SvgControl {...props} />);
  const content = result.container.querySelector<HTMLElement>(".cm-content")!;
  return { onChange, content };
}

function paste(target: HTMLElement, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
  act(() => {
    target.dispatchEvent(event);
  });
}

test("pasted code is sanitized before it is inserted", () => {
  const { content, onChange } = editor();

  paste(content, UNSAFE);

  expect(content.textContent).toBe('<svg viewBox="0 0 4 4"><path d="M0 0"></path></svg>');
  expect(onChange).toHaveBeenLastCalledWith('<svg viewBox="0 0 4 4"><path d="M0 0"></path></svg>');
});

test("typed code is not changed", async () => {
  const { content, onChange } = editor();

  // The editor reads typed text back from the DOM it observes.
  content.querySelector(".cm-line")!.textContent = "<svg onload=x>";

  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("<svg onload=x>"));
});
