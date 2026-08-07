// @vitest-environment jsdom

import { createRef } from "react";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { selectControl } from "NextPress/components/input-controls/factory/selectControl";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { SubmitAction } from "NextPress/forms/client/NextpressForm";
import type { FormHandle } from "NextPress/forms/shared/formHandles";
import type { FormField } from "NextPress/forms/shared/formTypes";

const renders = vi.hoisted(() => new Map<string, number>());

interface CountedConfig {
  id: string;
  name: string;
  value?: string;
  onChange: (value: unknown) => void;
}

function CountedInput(config: CountedConfig) {
  renders.set(config.name, (renders.get(config.name) ?? 0) + 1);
  return <input id={config.id} value={config.value ?? ""} onChange={(event) => config.onChange(event.target.value)} />;
}

vi.mock("NextPress/components/input-controls/components/TextControl", () => ({ default: CountedInput }));
vi.mock("NextPress/components/input-controls/components/SelectControl", () => ({ default: CountedInput }));

beforeEach(() => renders.clear());
afterEach(cleanup);

function field(name: string, type: "text" | "select"): FormField {
  const control = type === "select" ? selectControl({ name, options: [] }) : textControl({ name });
  return { label: name, control };
}

function renderForm(fields: FormField[]) {
  const ref = createRef<FormHandle>();
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm ref={ref} action={action} fields={fields} submitLabel="Send" />);
  return ref;
}

function type(name: string, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}

test("a key press renders only the changed field", () => {
  renderForm([field("a", "text"), field("b", "text")]);
  const before = renders.get("b");

  type("a", "x");

  expect(screen.getByLabelText<HTMLInputElement>("a").value).toBe("x");
  expect(renders.get("b")).toBe(before);
});

test("a field with options from a handler does not render on a key press in another field", () => {
  const ref = renderForm([field("a", "text"), field("c", "select")]);
  act(() => ref.current!.getChoiceControl("c").setOptions([{ label: "One", value: "1" }]));
  const before = renders.get("c");

  type("a", "x");

  expect(renders.get("c")).toBe(before);
});
