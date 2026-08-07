// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import IconControl from "NextPress/components/input-controls/components/IconControl";
import type { IconControlSetting } from "NextPress/components/input-controls/types";

const getIconPreview = vi.hoisted(() => vi.fn());
const getIconList = vi.hoisted(() => vi.fn());
vi.mock("NextPress/icons/iconPreviewAction", () => ({ getIconPreview }));
vi.mock("NextPress/icons/iconListAction", () => ({ getIconList }));
vi.mock("NextPress/theme-variables/pickerColorsAction", () => ({ getPickerColors: vi.fn() }));

const SAVED: IconControlSetting = { name: "academic-cap", width: 32, height: 24, color: "#ff0000" };

afterEach(() => {
  cleanup();
  globalThis.__NEXTPRESS_ICON_PREVIEWS__ = undefined;
  globalThis.__NEXTPRESS_ICON_LIST__ = undefined;
  getIconPreview.mockReset();
  getIconList.mockReset();
});

const LIST = {
  outline: [
    { name: "academic-cap", svg: '<svg data-list="academic-cap"></svg>' },
    { name: "bolt", svg: '<svg data-list="bolt"></svg>' },
    { name: "bell", svg: '<svg data-list="bell"></svg>' },
  ],
  solid: [
    { name: "academic-cap-solid", svg: '<svg data-list="academic-cap-solid"></svg>' },
    { name: "bolt-solid", svg: '<svg data-list="bolt-solid"></svg>' },
  ],
};

function setup(props: { value?: IconControlSetting; default?: IconControlSetting; hideSize?: boolean; hideColor?: boolean; hideStroke?: boolean } = {}) {
  getIconPreview.mockImplementation(async (name: string) => `<svg data-icon="${name}"></svg>`);
  const onChange = vi.fn();
  render(<IconControl type="icon" name="icon" value={undefined} onChange={onChange} {...props} />);
  return onChange;
}

const width = () => screen.getByLabelText("W") as HTMLInputElement;
const height = () => screen.getByLabelText("H") as HTMLInputElement;

test("with no icon the button says Select icon and nothing is loaded", () => {
  setup();

  expect(screen.getByRole("button", { name: "Select icon" })).toBeTruthy();
  expect(getIconPreview).not.toHaveBeenCalled();
});

test("an empty name loads nothing", () => {
  setup({ value: { ...SAVED, name: "" } });

  expect(screen.getByRole("button", { name: "Select icon" })).toBeTruthy();
  expect(getIconPreview).not.toHaveBeenCalled();
});

test("a saved icon shows its name and its preview", async () => {
  setup({ value: SAVED });

  await waitFor(() => expect(document.querySelector('[data-icon="academic-cap"]')).not.toBeNull());
  expect(screen.getByText("academic-cap")).toBeTruthy();
  expect(getIconPreview).toHaveBeenCalledWith("academic-cap");
});

test("two controls with the same icon make one call", async () => {
  getIconPreview.mockImplementation(async (name: string) => `<svg data-icon="${name}"></svg>`);
  render(
    <>
      <IconControl type="icon" name="a" value={SAVED} onChange={vi.fn()} />
      <IconControl type="icon" name="b" value={SAVED} onChange={vi.fn()} />
    </>
  );

  await waitFor(() => expect(document.querySelectorAll('[data-icon="academic-cap"]')).toHaveLength(2));
  expect(getIconPreview).toHaveBeenCalledTimes(1);
});

test("the clear button empties the name and keeps the size and the color", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.click(screen.getByRole("button", { name: "Clear icon" }));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, name: "" });
});

test("there is no clear button when there is no icon", () => {
  setup();

  expect(screen.queryByRole("button", { name: "Clear icon" })).toBeNull();
});

test("the inputs show the saved size", () => {
  setup({ value: SAVED });

  expect(width().value).toBe("32");
  expect(height().value).toBe("24");
});

test("with no value the inputs show 24 by 24", () => {
  setup();

  expect(width().value).toBe("24");
  expect(height().value).toBe("24");
});

test("a new width is saved as a whole number", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(width(), { target: { value: "48" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, width: 48 });
});

test("a width below 1 or with a decimal part is not saved", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(width(), { target: { value: "0" } });
  fireEvent.change(width(), { target: { value: "2.5" } });
  fireEvent.change(width(), { target: { value: "" } });

  expect(onChange).not.toHaveBeenCalled();
});

test("the width can be emptied while the author types a new one", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(width(), { target: { value: "" } });
  expect(width().value).toBe("");

  fireEvent.change(width(), { target: { value: "5" } });
  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, width: 5 });
});

test("the width shows the saved value again when the input loses focus while empty", () => {
  setup({ value: SAVED });

  fireEvent.change(width(), { target: { value: "" } });
  fireEvent.blur(width());

  expect(width().value).toBe("32");
});

test("a new height is saved with the rest of the value", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(height(), { target: { value: "10" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, height: 10 });
});

test("a size typed with no value starts from the default", () => {
  const defaults = { name: "bolt", width: 20, height: 20, color: "" };
  const onChange = setup({ default: defaults });

  fireEvent.change(width(), { target: { value: "30" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...defaults, width: 30, height: 30 });
});

test("the color swatch sets the color", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "blue" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, color: "blue" });
});

test("a cleared color is saved as an empty string", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, color: "" });
});

test("the size clear button resets the width and the height to 24 by 24", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.click(screen.getByRole("button", { name: "Clear size" }));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, width: 24, height: 24 });
});

test("the size clear button resets to the size of the default", () => {
  const defaults = { name: "", width: 20, height: 18, color: "" };
  const onChange = setup({ value: SAVED, default: defaults });

  fireEvent.click(screen.getByRole("button", { name: "Clear size" }));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, width: 20, height: 18 });
});

test("there is no size clear button while the size is the default", () => {
  setup({ value: { ...SAVED, width: 24, height: 24 } });

  expect(screen.queryByRole("button", { name: "Clear size" })).toBeNull();
});

test("the color clear button empties the color and keeps the rest", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.click(screen.getByRole("button", { name: "Clear color" }));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, color: "" });
});

test("there is no color clear button while the color is empty", () => {
  setup({ value: { ...SAVED, color: "" } });

  expect(screen.queryByRole("button", { name: "Clear color" })).toBeNull();
});

test("hideSize removes the size clear button, and hideColor the color clear button", () => {
  const { unmount } = render(<IconControl type="icon" name="icon" value={SAVED} hideSize onChange={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Clear size" })).toBeNull();
  expect(screen.getByRole("button", { name: "Clear color" })).toBeTruthy();
  unmount();

  render(<IconControl type="icon" name="icon" value={SAVED} hideColor onChange={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Clear color" })).toBeNull();
  expect(screen.getByRole("button", { name: "Clear size" })).toBeTruthy();
});

test("hideSize removes the width and the height inputs", () => {
  setup({ value: SAVED, hideSize: true });

  expect(screen.queryByLabelText("W")).toBeNull();
  expect(screen.queryByLabelText("H")).toBeNull();
  expect(screen.getByRole("button", { name: "Pick a color" })).toBeTruthy();
});

test("a hidden size keeps the default when another part changes", () => {
  const defaults = { name: "", width: 20, height: 18, color: "" };
  const onChange = setup({ default: defaults, hideSize: true });

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "blue" } });

  expect(onChange).toHaveBeenLastCalledWith({ ...defaults, color: "blue" });
});

test("the nested color field posts nothing of its own", () => {
  setup({ value: SAVED });

  // A field with an empty name is not part of a form post.
  const named = [...document.querySelectorAll("input")].map((input) => input.name).filter((name) => name !== "");

  expect(named).toEqual(["icon"]);
});

test("hideColor removes the color swatch", () => {
  setup({ value: SAVED, hideColor: true });

  expect(screen.queryByRole("button", { name: "Pick a color" })).toBeNull();
  expect(screen.getByLabelText("W")).toBeTruthy();
});

const openPopup = () => fireEvent.click(screen.getByRole("button", { name: /Select icon|academic-cap/ }));
const dialog = () => screen.getByRole("dialog", { name: "Choose an icon" });
const iconButton = (name: string) => screen.getByRole("button", { name });

function setupPopup(props: Parameters<typeof setup>[0] = {}) {
  getIconList.mockResolvedValue(LIST);
  return setup(props);
}

test("the popup is closed until the selector button is clicked", () => {
  setupPopup();

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(getIconList).not.toHaveBeenCalled();
});

test("the selector button opens the popup with the icons in two groups", async () => {
  setupPopup();

  openPopup();

  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());
  expect(dialog()).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Outline" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Solid" })).toBeTruthy();
  expect(iconButton("bolt-solid")).toBeTruthy();
});

test("the popup shows the icon name as a tooltip", async () => {
  setupPopup();

  openPopup();

  await waitFor(() => expect(iconButton("bolt").getAttribute("title")).toBe("bolt"));
});

test("the search field filters the grid by name", async () => {
  setupPopup();
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), { target: { value: "BOL" } });

  expect(iconButton("bolt")).toBeTruthy();
  expect(iconButton("bolt-solid")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "bell" })).toBeNull();
  expect(screen.queryByRole("button", { name: "academic-cap" })).toBeNull();
});

test("a group with no match has no heading", async () => {
  setupPopup();
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), { target: { value: "bell" } });

  expect(screen.getByRole("heading", { name: "Outline" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Solid" })).toBeNull();
});

test("a search with no match says so", async () => {
  setupPopup();
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), { target: { value: "zzz" } });

  expect(screen.getByText("No icons match.")).toBeTruthy();
});

test("a click on an icon sets the name, keeps the size and the color, and closes the popup", async () => {
  const onChange = setupPopup({ value: SAVED });
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.click(iconButton("bolt"));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, name: "bolt" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a pick with no value starts from the default", async () => {
  const defaults = { name: "", width: 20, height: 20, color: "#00ff00" };
  const onChange = setupPopup({ default: defaults });
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.click(iconButton("bolt"));

  expect(onChange).toHaveBeenCalledWith({ ...defaults, name: "bolt" });
});

test("after a pick the preview comes from the list and makes no call", async () => {
  getIconList.mockResolvedValue(LIST);
  getIconPreview.mockImplementation(async (name: string) => `<svg data-icon="${name}"></svg>`);
  const Host = () => {
    const [value, setValue] = useState<IconControlSetting | undefined>(undefined);
    return <IconControl type="icon" name="icon" value={value} onChange={setValue} />;
  };
  render(<Host />);

  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());
  fireEvent.click(iconButton("bolt"));

  await waitFor(() => expect(document.querySelector('[data-list="bolt"]')).not.toBeNull());
  expect(getIconPreview).not.toHaveBeenCalled();
});

test("the list loads once for the tab, also for a second popup", async () => {
  setupPopup();
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());
  fireEvent.keyDown(dialog(), { key: "Escape" });

  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  expect(getIconList).toHaveBeenCalledTimes(1);
});

test("the Escape key and the backdrop close the popup", async () => {
  setupPopup();
  openPopup();
  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());

  fireEvent.keyDown(dialog(), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  openPopup();
  fireEvent.mouseDown(dialog());
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a failed load shows a message, and the next open tries again", async () => {
  getIconList.mockRejectedValueOnce(new Error("down"));
  setup();
  openPopup();

  await waitFor(() => expect(screen.getByText("Could not load the icons.")).toBeTruthy());

  fireEvent.keyDown(dialog(), { key: "Escape" });
  getIconList.mockResolvedValue(LIST);
  openPopup();

  await waitFor(() => expect(iconButton("bolt")).toBeTruthy());
});

test("with the link on, a new width sets the height too", () => {
  const onChange = setup({ value: { ...SAVED, width: 24, height: 24 } });

  fireEvent.change(width(), { target: { value: "40" } });

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, width: 40, height: 40 });
});

test("the link starts off for a width and a height that differ", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.change(width(), { target: { value: "40" } });

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, width: 40 });
});

test("turning the link on sets the height to the width", () => {
  const onChange = setup({ value: SAVED });

  fireEvent.click(screen.getByRole("switch", { name: "Link width and height" }));

  expect(onChange).toHaveBeenCalledWith({ ...SAVED, height: 32 });
});

test("an outline icon has a stroke width input, and a clear button once it is set", () => {
  const onChange = setup({ value: { ...SAVED, strokeWidth: 2 } });

  fireEvent.change(screen.getByDisplayValue("2"), { target: { value: "0.5" } });
  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, strokeWidth: 0.5 });

  fireEvent.click(screen.getByRole("button", { name: "Clear stroke width" }));
  expect(onChange).toHaveBeenLastCalledWith({ ...SAVED, strokeWidth: undefined });
});

test("a solid icon and hideStroke have no stroke width input", () => {
  setup({ value: { ...SAVED, name: "academic-cap-solid" } });
  expect(screen.queryByText("Stroke width")).toBeNull();
  cleanup();

  setup({ value: SAVED, hideStroke: true });
  expect(screen.queryByText("Stroke width")).toBeNull();
});
