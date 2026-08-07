// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import HtmlControl from "NextPress/components/input-controls/components/HtmlControl";
import type { HtmlControlConfig } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function editor(config: Partial<HtmlControlConfig> = {}) {
  const props: HtmlControlConfig = {
    type: "html",
    name: "body",
    value: "<p>{{email}}</p>",
    onChange: vi.fn(),
    ...config,
  };
  const result = render(<HtmlControl {...props} />);
  const content = () => result.container.querySelector(".cm-content")!;
  const hidden = () => result.container.querySelector<HTMLInputElement>('input[name="body"]')!;
  return { ...result, props, content, hidden };
}

test("the value is shown in the editor and posted by a hidden input", () => {
  const { content, hidden } = editor();

  expect(content().textContent).toBe("<p>{{email}}</p>");
  expect(hidden().value).toBe("<p>{{email}}</p>");
});

test("lines are numbered", () => {
  const { container } = editor({ value: "<p>\n</p>" });

  const numbers = [...container.querySelectorAll(".cm-lineNumbers .cm-gutterElement")]
    .map((element) => element.textContent)
    .filter((text) => text !== "");
  expect(numbers).toContain("2");
});

test("a value set from outside replaces the document", () => {
  const { rerender, props, content } = editor();

  rerender(<HtmlControl {...props} value="<h1>reset</h1>" />);

  expect(content().textContent).toBe("<h1>reset</h1>");
});

test("a highlight rule marks its matches with the rule colour", () => {
  const { container } = editor({
    highlights: [{ pattern: "\\{\\{email\\}\\}", color: "#c026d3", bold: true }],
  });

  const marked = container.querySelector<HTMLElement>(".cm-np-rule")!;
  expect(marked.textContent).toBe("{{email}}");
  expect(marked.style.getPropertyValue("--np-rule-color").trim()).toBe("#c026d3");
  expect(marked.style.getPropertyValue("--np-rule-weight").trim()).toBe("700");
});

test("a disabled editor cannot be edited", () => {
  const { content } = editor({ disabled: true });

  expect(content().getAttribute("contenteditable")).toBe("false");
});
