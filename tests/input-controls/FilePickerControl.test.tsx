// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import type { TableQuery } from "NextPress/cpanel-components/table/types";
import { readFormValue } from "NextPress/components/input-controls/formValues";

const actions = vi.hoisted(() => ({
  fetchMedia: vi.fn(),
  requestUpload: vi.fn(),
  pickMedia: vi.fn(),
}));
vi.mock("NextPress/media/actions", () => actions);

// The library reads these even with URL sync off.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/cpanel/page/builder",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: FilePickerControl } = await import(
  "NextPress/components/input-controls/components/FilePickerControl"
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

function setup(value?: PickedMedia, name = "image") {
  const onChange = vi.fn();
  const view = render(
    <form>
      <FilePickerControl
        type="filepicker"
        name={name}
        mediaTypes={["image/jpeg"]}
        value={value}
        onChange={onChange}
      />
    </form>
  );
  return { onChange, form: view.container.querySelector("form")! };
}

function lastQuery(): TableQuery {
  return actions.fetchMedia.mock.calls.at(-1)?.[0];
}

async function open(name = "Choose file") {
  fireEvent.click(screen.getByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("cat.jpg");
  return dialog;
}

// A plain click on a tile, as the picker has no detail view to open.
function select(dialog: HTMLElement, filename: string) {
  fireEvent.click(within(dialog).getByRole("button", { name: new RegExp(`^${filename}`) }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", BASE);
  actions.fetchMedia.mockReset();
  actions.pickMedia.mockReset();
  actions.fetchMedia.mockResolvedValue({
    rows: [mediaItem(1, "cat.jpg"), mediaItem(2, "dog.jpg")],
    total: 45,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("a value shows its thumb and its filename", () => {
  const { form } = setup(picked());

  expect(form.querySelector("img")?.getAttribute("src")).toBe(`${BASE}/a/thumb.webp`);
  expect(screen.getByText("cat.jpg")).toBeDefined();
});

test("an image with no thumb shows its full size", () => {
  const { form } = setup(picked({ sizes: { full: { key: "a/full.jpg" } } }));

  expect(form.querySelector("img")?.getAttribute("src")).toBe(`${BASE}/a/full.jpg`);
});

test("a file that is not an image shows a file icon", () => {
  const { form } = setup(
    picked({ filename: "doc.pdf", mimeType: "application/pdf", sizes: { full: { key: "a/doc.pdf" } } })
  );

  expect(form.querySelector("img")).toBeNull();
  expect(screen.getByTestId("filepicker-file-icon")).toBeDefined();
  expect(screen.getByText("doc.pdf")).toBeDefined();
});

test("Remove clears the value", () => {
  const { onChange } = setup(picked());

  fireEvent.click(screen.getByRole("button", { name: "Remove" }));

  expect(onChange).toHaveBeenCalledWith(undefined);
});

test("the form posts the JSON value, and the decoder reads it back", () => {
  const value = picked();
  const { form } = setup(value);

  expect(readFormValue({ type: "filepicker", name: "image" }, new FormData(form))).toEqual(value);
});

test("the modal is mounted into the body, outside the form", async () => {
  const { form } = setup();

  const dialog = await open();

  expect(form.contains(dialog)).toBe(false);
  expect(lastQuery().filters.mimeTypes).toBe("image/jpeg");
});

test("Pick is disabled until a file is selected", async () => {
  setup();
  const dialog = await open();
  const pick = within(dialog).getByRole("button", { name: "Pick" });

  expect(pick).toHaveProperty("disabled", true);

  select(dialog, "dog.jpg");

  expect(pick).toHaveProperty("disabled", false);
});

test("Pick stores what the pick action returns and closes the modal", async () => {
  const result = picked({ mediaId: 2, filename: "dog.jpg" });
  actions.pickMedia.mockResolvedValue(result);
  const { onChange } = setup();
  const dialog = await open();

  select(dialog, "dog.jpg");
  fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }));

  await waitFor(() => expect(onChange).toHaveBeenCalledWith(result));
  expect(actions.pickMedia).toHaveBeenCalledWith(2);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the modal has no Delete", async () => {
  setup();
  const dialog = await open();

  select(dialog, "dog.jpg");

  expect(within(dialog).getByText("1 selected")).toBeDefined();
  expect(within(dialog).queryByRole("button", { name: /Delete/ })).toBeNull();
});

test("a second open keeps the page and the search text", async () => {
  setup();
  let dialog = await open();

  fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
  await waitFor(() => expect(lastQuery().page).toBe(2));
  fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "cat" } });
  await waitFor(() => expect(lastQuery().filters.search).toBe("cat"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
  await waitFor(() => expect(lastQuery()).toMatchObject({ page: 2, filters: { search: "cat" } }));

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  const calls = actions.fetchMedia.mock.calls.length;

  fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
  dialog = await screen.findByRole("dialog");

  expect((within(dialog).getByLabelText("Search") as HTMLInputElement).value).toBe("cat");
  expect(within(dialog).getByText("2 / 3")).toBeDefined();
  expect(actions.fetchMedia.mock.calls.length).toBe(calls);
});

test("two controls share one modal", async () => {
  render(
    <>
      <FilePickerControl type="filepicker" name="a" value={undefined} onChange={vi.fn()} />
      <FilePickerControl type="filepicker" name="b" value={undefined} onChange={vi.fn()} />
    </>
  );
  const [first, second] = screen.getAllByRole("button", { name: "Choose file" });

  fireEvent.click(first);
  let dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "cat" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  await act(async () => fireEvent.click(second));
  dialog = await screen.findByRole("dialog");

  expect((within(dialog).getByLabelText("Search") as HTMLInputElement).value).toBe("cat");
  expect(document.body.querySelectorAll("[role=dialog]")).toHaveLength(1);
});
