// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import CssControl from "NextPress/components/input-controls/components/CssControl";
import type { CssControlConfig } from "NextPress/components/input-controls/types";
import { THIS_KEYWORD } from "NextPress/page-builder/element-settings/styleSettings";

afterEach(cleanup);

function editor(config: Partial<CssControlConfig> = {}) {
  const props: CssControlConfig = {
    type: "css",
    name: "customCss",
    value: "this { color: red; }",
    onChange: vi.fn(),
    ...config,
  };
  const result = render(<CssControl {...props} />);
  const content = () => result.container.querySelector(".cm-content")!;
  const hidden = () => result.container.querySelector<HTMLInputElement>('input[name="customCss"]')!;
  return { ...result, props, content, hidden };
}

test("the value is shown in the editor and posted by a hidden input", () => {
  const { content, hidden, container } = editor();

  expect(content().textContent).toBe("this { color: red; }");
  expect(hidden().value).toBe("this { color: red; }");
  expect(container.querySelector(".nextpress-control--css")).not.toBeNull();
});

test("a value set from outside replaces the document", () => {
  const { rerender, props, content } = editor();

  rerender(<CssControl {...props} value="this { margin: 0; }" />);

  expect(content().textContent).toBe("this { margin: 0; }");
});

test("the this keyword is marked, but not inside a longer word", () => {
  const { container } = editor({
    value: "this, thistle { }",
    highlights: [{ pattern: THIS_KEYWORD, color: "#9333ea", bold: true }],
  });

  const marked = [...container.querySelectorAll(".cm-np-rule")].map((element) => element.textContent);
  expect(marked).toEqual(["this"]);
});
