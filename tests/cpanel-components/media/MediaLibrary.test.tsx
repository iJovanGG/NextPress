// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { MediaListItem } from "NextPress/db/queries/media";
import type { MediaLibraryConfig } from "NextPress/cpanel-components/media/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/cpanel/media",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: MediaLibrary } = await import(
  "NextPress/cpanel-components/media/MediaLibrary"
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

const CONFIG: MediaLibraryConfig = {
  multipleSelect: true,
  mediaTypes: [],
  dropTarget: "none",
  syncUrl: false,
};

function setup(props: Partial<Parameters<typeof MediaLibrary>[0]> = {}) {
  const getData = vi.fn();
  return render(
    <MediaLibrary
      config={CONFIG}
      initialData={{ rows: [mediaItem(1, "cat.jpg"), mediaItem(2, "dog.jpg")], total: 2 }}
      getData={getData}
      requestUpload={vi.fn()}
      {...props}
    />
  );
}

function tile(filename: string) {
  return screen.getByRole("button", { name: new RegExp(`^${filename}`) });
}

afterEach(() => {
  cleanup();
});

test("a plain click selects a tile with no host prop given", () => {
  setup();

  fireEvent.click(tile("cat.jpg"));

  expect(screen.getByRole("checkbox", { name: "Select cat.jpg" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
});

test("a host-controlled click reports to the host instead of selecting", () => {
  const onTileClick = vi.fn();
  setup({ selectedIds: new Set(), onTileClick });

  fireEvent.click(tile("cat.jpg"));

  expect(onTileClick).toHaveBeenCalledWith(1, false);
  expect(screen.getByRole("checkbox", { name: "Select cat.jpg" })).toHaveProperty(
    "ariaChecked",
    "false"
  );
});

test("a tile shows selected when its id is in the host's selectedIds", () => {
  setup({ selectedIds: new Set([2]), onTileClick: vi.fn() });

  expect(screen.getByRole("checkbox", { name: "Select dog.jpg" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
  expect(screen.getByRole("checkbox", { name: "Select cat.jpg" })).toHaveProperty(
    "ariaChecked",
    "false"
  );
});

test("shift-click still range-selects with no host prop given", () => {
  const getData = vi.fn();
  render(
    <MediaLibrary
      config={CONFIG}
      initialData={{
        rows: [mediaItem(1, "cat.jpg"), mediaItem(2, "dog.jpg"), mediaItem(3, "fox.jpg")],
        total: 3,
      }}
      getData={getData}
      requestUpload={vi.fn()}
    />
  );

  fireEvent.click(tile("cat.jpg"));
  fireEvent.click(tile("fox.jpg"), { shiftKey: true });

  expect(screen.getByRole("checkbox", { name: "Select cat.jpg" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
  expect(screen.getByRole("checkbox", { name: "Select dog.jpg" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
  expect(screen.getByRole("checkbox", { name: "Select fox.jpg" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
});

test("onSelectionChange still reports the selected items with no host prop given", () => {
  const onSelectionChange = vi.fn();
  setup({ onSelectionChange });

  fireEvent.click(tile("cat.jpg"));

  expect(onSelectionChange).toHaveBeenCalledWith([expect.objectContaining({ id: 1 })]);
});

test("onSelectionChange is not called in host-controlled mode", () => {
  const onSelectionChange = vi.fn();
  setup({ selectedIds: new Set(), onTileClick: vi.fn(), onSelectionChange });

  fireEvent.click(tile("cat.jpg"));

  expect(onSelectionChange).not.toHaveBeenCalled();
});
