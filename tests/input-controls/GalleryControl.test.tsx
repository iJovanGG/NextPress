// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import type { TableQuery } from "NextPress/cpanel-components/table/types";
import { readFormValue } from "NextPress/components/input-controls/formValues";

const actions = vi.hoisted(() => ({
  fetchMedia: vi.fn(),
  requestUpload: vi.fn(),
  pickManyMedia: vi.fn(),
}));
vi.mock("NextPress/media/actions", () => actions);

// The library reads these even with URL sync off.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/cpanel/page/builder",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: GalleryControl } = await import(
  "NextPress/components/input-controls/components/GalleryControl"
);

const BASE = "https://media.test";

function mediaItem(id: number, filename: string): MediaListItem {
  return {
    id,
    filename,
    mimeType: "image/jpeg",
    size: 100,
    width: null,
    height: null,
    createdAt: new Date(2026, 0, 1),
    url: `${BASE}/${id}.jpg`,
    thumbUrl: `${BASE}/${id}-thumb.jpg`,
  };
}

function picked(overrides: Partial<PickedMedia> = {}): PickedMedia {
  return {
    mediaId: 1,
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 100,
    alt: null,
    sizes: { full: { key: "a/full.jpg" }, thumb: { key: "a/thumb.webp" } },
    ...overrides,
  };
}

function setup(
  value?: PickedMedia[],
  name = "images",
  limits: { minItems?: number; maxItems?: number } = {}
) {
  const onChange = vi.fn();
  const view = render(
    <form>
      <GalleryControl
        type="gallery"
        name={name}
        mediaTypes={["image/jpeg"]}
        value={value}
        onChange={onChange}
        {...limits}
      />
    </form>
  );
  return { onChange, form: view.container.querySelector("form")! };
}

function lastQuery(): TableQuery {
  return actions.fetchMedia.mock.calls.at(-1)?.[0];
}

async function open(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("cat.jpg");
  return dialog;
}

// A plain click on a tile's select control, as the picker has no detail view.
function toggle(dialog: HTMLElement, filename: string) {
  fireEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(`^Select ${filename}`) }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", BASE);
  actions.fetchMedia.mockReset();
  actions.pickManyMedia.mockReset();
  actions.fetchMedia.mockResolvedValue({
    rows: [mediaItem(1, "cat.jpg"), mediaItem(2, "dog.jpg")],
    total: 2,
  });
  // jsdom has no layout; each chosen item reports its rect from a left offset
  // on its li, 64px apart (the thumbnail size), as a row of fixed-size tiles.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const left = Number(this.getAttribute("data-rect-left") ?? "0");
    return { left, top: 0, width: 64, height: 64, x: left, y: 0, right: left + 64, bottom: 64, toJSON: () => ({}) };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("an empty gallery shows no thumbnails and the Add images button", () => {
  setup();

  expect(screen.getByRole("button", { name: "Add images" })).toBeDefined();
  expect(screen.queryByRole("img")).toBeNull();
});

test("a full gallery shows a thumbnail per item and the Edit gallery button", () => {
  const { form } = setup([
    picked(),
    picked({ mediaId: 2, filename: "dog.jpg", sizes: { full: { key: "a/dog.jpg" } } }),
  ]);

  expect(screen.getByRole("button", { name: "Edit gallery" })).toBeDefined();
  const images = form.querySelectorAll("img");
  expect(images).toHaveLength(2);
  expect(images[0].closest("button")).toHaveProperty("title", "cat.jpg");
  expect(images[1].closest("button")).toHaveProperty("title", "dog.jpg");
});

test("a file that is not an image shows a file icon with the filename as its tooltip", () => {
  setup([
    picked({ filename: "doc.pdf", mimeType: "application/pdf", sizes: { full: { key: "a/doc.pdf" } } }),
  ]);

  expect(screen.queryByRole("img")).toBeNull();
  const icon = screen.getByTestId("gallery-file-icon");
  expect(icon.closest("button")).toHaveProperty("title", "doc.pdf");
});

test("the modal opens from the button", async () => {
  const { form } = setup();

  const dialog = await open("Add images");

  expect(form.contains(dialog)).toBe(false);
  expect(lastQuery().filters.mimeTypes).toBe("image/jpeg");
});

function checked(dialog: HTMLElement, filename: string): string | null {
  return within(dialog)
    .getByRole("checkbox", { name: new RegExp(`^Select ${filename}`) })
    .getAttribute("aria-checked");
}

test("a click on a library tile not yet chosen adds it to the end", async () => {
  setup([picked()]);
  const dialog = await open("Edit gallery");

  toggle(dialog, "dog.jpg");

  expect(checked(dialog, "cat.jpg")).toBe("true");
  expect(checked(dialog, "dog.jpg")).toBe("true");
});

test("a click on an already-chosen library tile removes it fully", async () => {
  setup([picked()]);
  const dialog = await open("Edit gallery");

  toggle(dialog, "cat.jpg");

  expect(checked(dialog, "cat.jpg")).toBe("false");
});

function chosenSection(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("group", { name: "Chosen images" });
}

function removeButton(dialog: HTMLElement, filename: string): HTMLElement {
  return within(chosenSection(dialog)).getByRole("button", { name: `Remove ${filename}` });
}

function chosenItem(dialog: HTMLElement, filename: string): HTMLElement {
  return removeButton(dialog, filename).closest("li")!;
}

test("an X on a chosen item fades it, and a second click restores it", async () => {
  setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })]);
  const dialog = await open("Edit gallery");

  fireEvent.click(removeButton(dialog, "cat.jpg"));

  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("true");
  expect(checked(dialog, "cat.jpg")).toBe("false");

  fireEvent.click(within(chosenItem(dialog, "cat.jpg")).getByTitle("cat.jpg"));

  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("false");
  expect(checked(dialog, "cat.jpg")).toBe("true");
});

test("a library-tile click on a faded item restores it in place, not as a second copy", async () => {
  setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })]);
  const dialog = await open("Edit gallery");

  fireEvent.click(removeButton(dialog, "cat.jpg"));
  toggle(dialog, "cat.jpg");

  const section = chosenSection(dialog);
  expect(within(section).getAllByRole("button", { name: /^Remove /i })).toHaveLength(2);
  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("false");
  expect(checked(dialog, "cat.jpg")).toBe("true");
});

test("Clear fades every chosen item, and each can still be restored", async () => {
  setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })]);
  const dialog = await open("Edit gallery");

  fireEvent.click(within(chosenSection(dialog)).getByRole("button", { name: "Clear" }));

  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("true");
  expect(chosenItem(dialog, "dog.jpg").getAttribute("data-removed")).toBe("true");
  expect(checked(dialog, "cat.jpg")).toBe("false");
  expect(checked(dialog, "dog.jpg")).toBe("false");

  fireEvent.click(removeButton(dialog, "cat.jpg"));

  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("false");
  expect(chosenItem(dialog, "dog.jpg").getAttribute("data-removed")).toBe("true");
});

test("the count line reflects the live kept and removed counts", async () => {
  setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })]);
  const dialog = await open("Edit gallery");
  const section = chosenSection(dialog);

  expect(within(section).getByText("2 chosen, 0 removed")).toBeDefined();

  fireEvent.click(removeButton(dialog, "cat.jpg"));

  expect(within(section).getByText("1 chosen, 1 removed")).toBeDefined();
});

function grabHandle(dialog: HTMLElement, filename: string): HTMLElement {
  return within(chosenItem(dialog, filename)).getByRole("button", { name: `Reorder ${filename}` });
}

// The mouse sensor starts after 5px, then the drop goes wherever the pointer
// stops; each li reports its rect from data-rect-left, so x doubles as "over
// this tile". Prior art: tests/page-builder/builderDrag.test.tsx.
//
// dnd-kit swallows the ghost click that trails a real mouseup for 50ms (a
// document-level listener removed by a timeout), so a caller that clicks
// right after a drag must await this before firing that click.
async function drag(handle: Element, x: number) {
  fireEvent.mouseDown(handle, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.mouseMove(document, { clientX: 10, clientY: 0 });
  fireEvent.mouseMove(document, { clientX: x, clientY: 0 });
  fireEvent.mouseUp(document, { clientX: x, clientY: 0 });
  await new Promise((resolve) => setTimeout(resolve, 60));
}

test("dragging a chosen item to a new position changes the order Apply sends", async () => {
  const { onChange } = setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })]);
  const dialog = await open("Edit gallery");

  chosenItem(dialog, "cat.jpg").setAttribute("data-rect-left", "0");
  chosenItem(dialog, "dog.jpg").setAttribute("data-rect-left", "64");

  await drag(grabHandle(dialog, "cat.jpg"), 100);
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange).toHaveBeenCalledWith([
    picked({ mediaId: 2, filename: "dog.jpg" }),
    picked(),
  ]);
});

test("a drag that reorders a faded item keeps it faded and keeps the new position when later restored", async () => {
  const { onChange } = setup([
    picked(),
    picked({ mediaId: 2, filename: "dog.jpg" }),
    picked({ mediaId: 3, filename: "fox.jpg" }),
  ]);
  const dialog = await open("Edit gallery");

  fireEvent.click(removeButton(dialog, "cat.jpg"));

  chosenItem(dialog, "cat.jpg").setAttribute("data-rect-left", "0");
  chosenItem(dialog, "dog.jpg").setAttribute("data-rect-left", "64");
  chosenItem(dialog, "fox.jpg").setAttribute("data-rect-left", "128");

  // Drag the faded cat.jpg past fox.jpg, to the end of the list.
  await drag(grabHandle(dialog, "cat.jpg"), 150);

  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("true");

  fireEvent.click(within(chosenItem(dialog, "cat.jpg")).getByTitle("cat.jpg"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange).toHaveBeenCalledWith([
    picked({ mediaId: 2, filename: "dog.jpg" }),
    picked({ mediaId: 3, filename: "fox.jpg" }),
    picked(),
  ]);
});

test("the count line shows the limits when they are set", async () => {
  setup([picked(), picked({ mediaId: 2, filename: "dog.jpg" })], "images", {
    minItems: 2,
    maxItems: 6,
  });
  const dialog = await open("Edit gallery");
  const section = chosenSection(dialog);

  expect(within(section).getByText("2 chosen, 0 removed (2 to 6)")).toBeDefined();
});

function applyButton(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("button", { name: "Apply" });
}

test("Apply is disabled below minItems, with a message, and enabled within range", async () => {
  setup([picked()], "images", { minItems: 2, maxItems: 6 });
  const dialog = await open("Edit gallery");

  expect(applyButton(dialog)).toHaveProperty("disabled", true);
  expect(within(dialog).getByText("Choose at least 2")).toBeDefined();

  toggle(dialog, "dog.jpg");

  expect(applyButton(dialog)).toHaveProperty("disabled", false);
  expect(within(dialog).queryByText("Choose at least 2")).toBeNull();
});

test("Apply is disabled above maxItems, with a message", async () => {
  actions.fetchMedia.mockResolvedValue({
    rows: [mediaItem(1, "cat.jpg"), mediaItem(2, "dog.jpg"), mediaItem(3, "fox.jpg")],
    total: 3,
  });
  setup(
    [picked(), picked({ mediaId: 2, filename: "dog.jpg" })],
    "images",
    { minItems: 2, maxItems: 2 }
  );
  const dialog = await open("Edit gallery");

  expect(applyButton(dialog)).toHaveProperty("disabled", false);

  toggle(dialog, "fox.jpg");

  expect(applyButton(dialog)).toHaveProperty("disabled", true);
  expect(within(dialog).getByText("Choose at most 2")).toBeDefined();
});

test("Apply stays enabled at a kept count of 0, since it clears the field", async () => {
  setup([picked()], "images", { minItems: 2, maxItems: 6 });
  const dialog = await open("Edit gallery");

  toggle(dialog, "cat.jpg");

  expect(applyButton(dialog)).toHaveProperty("disabled", false);
});

test("Apply reads only the newly chosen items with one batch call, in order", async () => {
  actions.pickManyMedia.mockResolvedValue([
    { ...picked({ mediaId: 2, filename: "dog.jpg", sizes: { full: { key: "a/dog.jpg" } } }) },
  ]);
  const { onChange } = setup([picked()]);
  const dialog = await open("Edit gallery");

  toggle(dialog, "dog.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(actions.pickManyMedia).toHaveBeenCalledTimes(1);
  expect(actions.pickManyMedia).toHaveBeenCalledWith([2]);
  expect(onChange).toHaveBeenCalledWith([
    picked(),
    picked({ mediaId: 2, filename: "dog.jpg", sizes: { full: { key: "a/dog.jpg" } } }),
  ]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Apply after Clear-then-restore-some sends only the still-kept items in their original relative order", async () => {
  const { onChange } = setup([
    picked(),
    picked({ mediaId: 2, filename: "dog.jpg" }),
    picked({ mediaId: 3, filename: "fox.jpg" }),
  ]);
  const dialog = await open("Edit gallery");

  fireEvent.click(within(chosenSection(dialog)).getByRole("button", { name: "Clear" }));
  fireEvent.click(removeButton(dialog, "dog.jpg"));
  fireEvent.click(removeButton(dialog, "cat.jpg"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(onChange).toHaveBeenCalledWith([
    picked(),
    picked({ mediaId: 2, filename: "dog.jpg" }),
  ]);
});

test("Apply stops and fades items the batch read no longer returns, with a count message", async () => {
  actions.pickManyMedia.mockResolvedValue([]);
  const { onChange } = setup([picked()]);
  const dialog = await open("Edit gallery");

  toggle(dialog, "dog.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() =>
    expect(within(dialog).getByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("1 file is no longer available.")
    )
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeDefined();
  expect(chosenItem(dialog, "dog.jpg").getAttribute("data-removed")).toBe("true");
  expect(chosenItem(dialog, "cat.jpg").getAttribute("data-removed")).toBe("false");

  actions.pickManyMedia.mockReset();
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalledWith([picked()]));
  expect(actions.pickManyMedia).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Apply stops for several files no longer available, pluralized", async () => {
  actions.pickManyMedia.mockResolvedValue([]);
  const { onChange } = setup([]);
  const dialog = await open("Add images");

  toggle(dialog, "cat.jpg");
  toggle(dialog, "dog.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() =>
    expect(within(dialog).getByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringContaining("2 files are no longer available.")
    )
  );
  expect(onChange).not.toHaveBeenCalled();
});

test("Apply with no items sends undefined", async () => {
  const { onChange } = setup([picked()]);
  const dialog = await open("Edit gallery");

  toggle(dialog, "cat.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(onChange).toHaveBeenCalledWith(undefined));
});

test("Cancel discards changes, and a reopen starts fresh from the current value", async () => {
  const { onChange } = setup([picked()]);
  let dialog = await open("Edit gallery");

  toggle(dialog, "dog.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();

  dialog = await open("Edit gallery");
  expect(checked(dialog, "dog.jpg")).toBe("false");
});

test("the form posts the JSON value, and the decoder reads it back", () => {
  const value = [picked(), picked({ mediaId: 2, filename: "dog.jpg" })];
  const { form } = setup(value);

  expect(readFormValue({ type: "gallery", name: "images" }, new FormData(form))).toEqual(value);
});
