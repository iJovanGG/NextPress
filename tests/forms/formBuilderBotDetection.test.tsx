// @vitest-environment jsdom

import { DndContext } from "@dnd-kit/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FormCanvas from "NextPress/forms/client/builder/FormCanvas";
import FormSettings from "NextPress/forms/client/builder/FormSettings";
import { DEFAULT_FORM_OPTIONS, type FormOptions } from "NextPress/forms/shared/formOptions";

// The controls import server modules that open the database at import.
vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/authentication/auth", () => ({ auth: {} }));

afterEach(cleanup);

const WARNING = "Bot detection is off for this site. Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY to turn it on.";

function settingsFor(options: FormOptions, botDetectionAvailable: boolean, onOptions = vi.fn()) {
  const values = { title: "Contact", name: "contact", submitLabel: "Send", options };
  return render(
    <FormSettings values={values} fields={[]} onChange={vi.fn()} onOptions={onOptions} botDetectionAvailable={botDetectionAvailable} />,
  );
}

function botSwitch(container: HTMLElement): HTMLElement {
  const hidden = container.querySelector('input[name="botDetection"]');
  return hidden?.previousElementSibling as HTMLElement;
}

test("the bot detection switch is on for a form saved without the option", () => {
  const { botDetection: _removed, ...saved } = DEFAULT_FORM_OPTIONS;
  const { container } = settingsFor(saved, true);

  expect(botSwitch(container).getAttribute("aria-checked")).toBe("true");
});

test("the bot detection switch is off when the option is false", () => {
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, botDetection: false }, true);

  expect(botSwitch(container).getAttribute("aria-checked")).toBe("false");
});

test("a click on the switch changes the option", () => {
  const onOptions = vi.fn();
  const { container } = settingsFor(DEFAULT_FORM_OPTIONS, true, onOptions);

  fireEvent.click(botSwitch(container));

  expect(onOptions).toHaveBeenCalledWith({ botDetection: false });
});

test("the switch shows for a custom form too", () => {
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, type: "custom" }, true);

  expect(botSwitch(container)).toBeTruthy();
});

test("without keys a warning shows under the switch, and the switch still changes the option", () => {
  const onOptions = vi.fn();
  const { container } = settingsFor(DEFAULT_FORM_OPTIONS, false, onOptions);

  expect(screen.getByText(WARNING)).toBeTruthy();
  fireEvent.click(botSwitch(container));
  expect(onOptions).toHaveBeenCalledWith({ botDetection: false });
});

test("with keys there is no warning", () => {
  settingsFor(DEFAULT_FORM_OPTIONS, true);

  expect(screen.queryByText(WARNING)).toBeNull();
});

function canvasWith(botDetection: boolean) {
  return render(
    <DndContext>
      <FormCanvas
        fields={[]}
        sizeId="xlarge"
        selectedKey={undefined}
        botDetection={botDetection}
        onSelect={vi.fn()}
        onMove={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
      />
    </DndContext>,
  );
}

test("the canvas shows a bot detection placeholder when the switch is on", () => {
  canvasWith(true);

  expect(screen.getByText("Bot detection")).toBeTruthy();
});

test("the canvas shows no placeholder when the switch is off", () => {
  canvasWith(false);

  expect(screen.queryByText("Bot detection")).toBeNull();
});
