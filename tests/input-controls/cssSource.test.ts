import { expect, test, vi } from "vitest";
import { scanCss } from "NextPress/components/input-controls/cssSource";

const CSS = '/* a */ @media (x) { a { content: "b"; width: 1px } } @keyframes k { from { top: 0 } 50% { top: 1px } }';

test("without callbacks the output is the input", () => {
  expect(scanCss(CSS)).toEqual({ css: CSS });
});

test("the selector callback does not get @keyframes steps", () => {
  const selector = vi.fn((prelude: string) => prelude);
  scanCss(CSS, { selector });
  expect(selector.mock.calls.map(([prelude]) => prelude.trim())).toEqual(["a"]);
});

test("the at-rule callback gets each prelude outside @keyframes", () => {
  const atRule = vi.fn((prelude: string) => ({ prelude }));
  scanCss("@supports (a) { @media (x) { a { top: 0 } } } @keyframes k { @media (y) { } }", { atRule });
  expect(atRule.mock.calls.map(([prelude]) => prelude.trim())).toEqual(["@supports (a)", "@media (x)", "@keyframes k"]);
});

test("an at-rule rewrite changes the prelude and adds text after the block", () => {
  const { css } = scanCss("@media (x) { a { top: 0 } } b { top: 0 }", {
    atRule: () => ({ prelude: "@media (y) { @container (z) ", close: "}" }),
  });
  expect(css).toBe("@media (y) { @container (z) { a { top: 0 } }} b { top: 0 }");
});

test("an undefined at-rule rewrite removes the block, but the block is still checked", () => {
  const atRule = () => undefined;
  expect(scanCss("@media print { a { top: 0 } } b { top: 0 }", { atRule }).css).toBe(" b { top: 0 }");
  expect(scanCss("@media print { a { top: 0 }", { atRule }).problem).toBe("A { is not closed");
});

test("the value callback gets the value text, without strings or comments", () => {
  const value = vi.fn((text: string) => text.toUpperCase());
  const { css } = scanCss('a { content: "x" y /* z */; top: 1px }', { value });
  expect(css).toBe('a { content: "x" Y /* z */; top: 1PX }');
  expect(value.mock.calls.map(([text]) => text)).toEqual([" ", " y ", " 1px "]);
});
