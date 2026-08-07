// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ColorControl from "NextPress/components/input-controls/components/ColorControl";

const getPickerColors = vi.hoisted(() => vi.fn());
vi.mock("NextPress/theme-variables/pickerColorsAction", () => ({ getPickerColors }));

afterEach(() => {
  cleanup();
  globalThis.__NEXTPRESS_BUILDER__ = undefined;
  globalThis.__NEXTPRESS_SITE_COLORS__ = undefined;
  getPickerColors.mockReset();
  document.querySelector(".np-canvas")?.remove();
});

// The builder sets the flag. The canvas box holds the variable values.
function inBuilder(values: Record<string, string>) {
  globalThis.__NEXTPRESS_BUILDER__ = true;
  const canvas = document.createElement("div");
  canvas.className = "np-canvas";
  for (const [name, value] of Object.entries(values)) canvas.style.setProperty(name, value);
  document.body.append(canvas);
  getPickerColors.mockResolvedValue([
    { varName: "--color-card", label: "Card" },
    { varName: "--color-accent", label: "Accent" },
    { varName: "--color-empty", label: "Empty" },
  ]);
}

function setup(value?: string, alpha = false) {
  const onChange = vi.fn();
  render(<ColorControl type="color" name="tone" value={value} alpha={alpha} onChange={onChange} />);
  return onChange;
}

const swatch = () => screen.getByRole("button", { name: "Pick a color" });
const open = () => fireEvent.click(swatch());
const hex = () => screen.getByLabelText("Hex") as HTMLInputElement;
const opacity = () => screen.getByLabelText("Opacity") as HTMLInputElement;
const hue = () => screen.getByLabelText("Hue") as HTMLInputElement;

test("the row has a swatch and the stored color as text, and no hex or opacity input", () => {
  setup("rgba(255, 0, 0, 0.5)", true);

  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("rgba(255, 0, 0, 0.5)");
  expect(screen.queryByLabelText("Hex")).toBeNull();
  expect(screen.queryByLabelText("Opacity")).toBeNull();
});

test("the text input still stores what is typed", () => {
  const onChange = setup("#ff0000");

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "blue" } });
  expect(onChange).toHaveBeenLastCalledWith("blue");

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  expect(onChange).toHaveBeenLastCalledWith(undefined);
});

test("a typed variable name is stored as var(), and a typed var() is not accepted", () => {
  const onChange = setup("#ff0000");

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "--color-card" } });
  expect(onChange).toHaveBeenLastCalledWith("var(--color-card)");

  onChange.mockClear();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "var(--color-card)" } });
  expect(onChange).not.toHaveBeenCalled();
});

test("a var() value shows the variable name in the text field", () => {
  setup("var(--color-card)");

  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("--color-card");
  expect((document.querySelector('input[name="tone"]') as HTMLInputElement).value).toBe("var(--color-card)");
});

test("a click on the swatch opens the picker with the hex of the color, and a second click closes it", () => {
  setup("#ff8000");
  expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();

  open();
  expect(screen.getByRole("dialog", { name: "Color picker" })).toBeTruthy();
  expect(hex().value).toBe("#ff8000");
  expect(swatch().getAttribute("aria-expanded")).toBe("true");

  open();
  expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();
});

test("Escape and a click outside close the picker", () => {
  setup("#ff8000");
  open();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();

  open();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();

  open();
  fireEvent.mouseDown(hex());
  expect(screen.getByRole("dialog", { name: "Color picker" })).toBeTruthy();
});

test("a field without the alpha option has no opacity input or slider in the picker", () => {
  setup("#ff0000");
  open();

  expect(screen.queryByLabelText("Opacity")).toBeNull();
  expect(screen.queryByLabelText("Opacity slider")).toBeNull();
  expect(hex()).toBeTruthy();
});

test("with the alpha option the picker shows the opacity in percent", () => {
  setup("rgba(255, 0, 0, 0.5)", true);
  open();

  expect(opacity().value).toBe("50");
  expect(hex().value).toBe("#ff0000");
});

test("a typed valid hex is stored and keeps the opacity", () => {
  const onChange = setup("rgba(255, 0, 0, 0.5)", true);
  open();

  fireEvent.change(hex(), { target: { value: "#00ff00" } });

  expect(onChange).toHaveBeenLastCalledWith("rgba(0, 255, 0, 0.5)");
});

test("a half typed hex is not stored, and resets when the input loses focus", () => {
  const onChange = setup("#ff0000", true);
  open();

  fireEvent.change(hex(), { target: { value: "#00f" } });
  expect(onChange).toHaveBeenLastCalledWith("#0000ff");
  onChange.mockClear();
  fireEvent.change(hex(), { target: { value: "#00" } });

  expect(onChange).not.toHaveBeenCalled();
  expect(hex().value).toBe("#00");
  fireEvent.blur(hex());
  expect(hex().value).toBe("#0000ff");
});

test("a typed hex with an alpha uses that alpha on a field with the option", () => {
  const onChange = setup("#ff0000", true);
  open();

  fireEvent.change(hex(), { target: { value: "#00ff0080" } });

  expect(onChange).toHaveBeenLastCalledWith("rgba(0, 255, 0, 0.5)");
});

test("the opacity input stores rgba, and 100 stores the plain hex", () => {
  const onChange = setup("#ff0000", true);
  open();

  fireEvent.change(opacity(), { target: { value: "25" } });
  expect(onChange).toHaveBeenLastCalledWith("rgba(255, 0, 0, 0.25)");

  fireEvent.change(opacity(), { target: { value: "100" } });
  expect(onChange).toHaveBeenLastCalledWith("#ff0000");
});

test("the opacity slider and the opacity input are the same value", () => {
  const onChange = setup("#ff0000", true);
  open();

  fireEvent.change(screen.getByLabelText("Opacity slider"), { target: { value: "40" } });

  expect(onChange).toHaveBeenLastCalledWith("rgba(255, 0, 0, 0.4)");
  expect(opacity().value).toBe("40");
});

test("the hue slider changes the hue and keeps saturation, brightness and opacity", () => {
  const onChange = setup("rgba(255, 0, 0, 0.5)", true);
  open();

  fireEvent.change(hue(), { target: { value: "120" } });

  expect(onChange).toHaveBeenLastCalledWith("rgba(0, 255, 0, 0.5)");
});

test("the arrow keys move the color area", () => {
  const onChange = setup("#ff0000");
  open();
  const area = screen.getByRole("slider", { name: "Saturation and brightness" });

  fireEvent.keyDown(area, { key: "ArrowLeft", shiftKey: true });

  // Saturation 100 to 90 gives a lighter red.
  expect(onChange).toHaveBeenLastCalledWith("#ff1a1a");
});

test("outside the builder the popup has no site color list and calls no action", () => {
  setup("#ff0000");
  open();

  expect(screen.queryByRole("list", { name: "Site colors" })).toBeNull();
  expect(getPickerColors).not.toHaveBeenCalled();
});

test("in the builder the list shows each color with a value, and skips a color with no value", async () => {
  inBuilder({ "--color-card": "#ffffff", "--color-accent": "#ff8000" });
  setup("#ff0000");
  open();

  const items = await screen.findAllByRole("button", { name: /Card|Accent|Empty/ });
  expect(items.map((item) => item.textContent)).toEqual(["Card", "Accent"]);
  expect(items[0].getAttribute("title")).toBe("--color-card");
});

test("a click on a list item stores var() and the picker stays open", async () => {
  inBuilder({ "--color-card": "#ffffff", "--color-accent": "#ff8000" });
  const onChange = setup("#ff0000");
  open();

  fireEvent.click(await screen.findByRole("button", { name: "Accent" }));

  expect(onChange).toHaveBeenLastCalledWith("var(--color-accent)");
  expect(screen.getByRole("dialog", { name: "Color picker" })).toBeTruthy();
  expect(hex().value).toBe("#ff8000");
});

test("a scroll inside the list keeps the picker open, and a scroll outside closes it", async () => {
  inBuilder({ "--color-card": "#ffffff" });
  setup("#ff0000");
  open();
  const list = await screen.findByRole("list", { name: "Site colors" });

  fireEvent.scroll(list);
  expect(screen.getByRole("dialog", { name: "Color picker" })).toBeTruthy();

  fireEvent.scroll(document.body);
  expect(screen.queryByRole("dialog", { name: "Color picker" })).toBeNull();
});

test("a change in the picker after a click stores a plain color", async () => {
  inBuilder({ "--color-accent": "#ff8000" });
  const onChange = setup("#ff0000");
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Accent" }));

  fireEvent.change(hue(), { target: { value: "120" } });

  expect(onChange).toHaveBeenLastCalledWith("#00ff00");
});

const paintOf = (element: HTMLElement) => element.style.background;

test("a var() value in the list paints the swatch, and the picker opens on that color", async () => {
  inBuilder({ "--color-card": "#ffffff", "--color-accent": "#ff8000" });
  const onChange = setup("var(--color-accent)");

  await waitFor(() => expect(paintOf(swatch())).toContain("rgb(255, 128, 0)"));
  open();

  expect(hex().value).toBe("#ff8000");
  expect(onChange).not.toHaveBeenCalled();
});

test("the list marks the item of the current value", async () => {
  inBuilder({ "--color-card": "#ffffff", "--color-accent": "#ff8000" });
  setup("var(--color-accent)");
  open();

  expect((await screen.findByRole("button", { name: "Accent" })).getAttribute("aria-current")).toBe("true");
  expect(screen.getByRole("button", { name: "Card" }).getAttribute("aria-current")).toBeNull();
});

test("a value that the picker cannot read shows as the nearest hex, and the saved value stays", async () => {
  inBuilder({ "--color-accent": "oklch(0.6 0.1 250)" });
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    set fillStyle(_value: string) {},
    get fillStyle() {
      return "#336699";
    },
  } as unknown as CanvasRenderingContext2D);
  const onChange = setup("var(--color-accent)");
  await waitFor(() => expect(paintOf(swatch())).toContain("rgb(51, 102, 153)"));
  open();

  expect(hex().value).toBe("#336699");
  expect(onChange).not.toHaveBeenCalled();
  getContext.mockRestore();
});

test("a var() that is not in the list keeps its name, shows an empty swatch and changes nothing", async () => {
  inBuilder({ "--color-card": "#ffffff" });
  const onChange = setup("var(--color-gone)");
  open();
  await screen.findByRole("button", { name: "Card" });

  expect((screen.getAllByRole("textbox")[0] as HTMLInputElement).value).toBe("--color-gone");
  // Only the checkerboard paints: a color would add a linear-gradient layer.
  expect(paintOf(swatch())).not.toContain("linear-gradient");
  expect(onChange).not.toHaveBeenCalled();
});

test("two pickers that open together cause one action call", async () => {
  inBuilder({ "--color-card": "#ffffff" });
  setup("#ff0000");
  setup("#00ff00");
  fireEvent.click(screen.getAllByRole("button", { name: "Pick a color" })[0]);
  fireEvent.click(screen.getAllByRole("button", { name: "Pick a color" })[1]);

  await waitFor(() => expect(screen.getAllByRole("button", { name: "Card" }).length).toBeGreaterThan(0));
  expect(getPickerColors).toHaveBeenCalledTimes(1);
});

test("a color name shows as typed in the row and as black in the picker", () => {
  setup("red");
  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("red");

  open();
  expect(hex().value).toBe("#000000");
});
