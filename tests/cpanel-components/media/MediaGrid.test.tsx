// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { MediaListItem } from "NextPress/db/queries/media";
import MediaGrid from "NextPress/cpanel-components/media/MediaGrid";

afterEach(cleanup);

function item(id: number, filename: string, mimeType: string): MediaListItem {
  return {
    id,
    filename,
    mimeType,
    size: 100,
    width: null,
    height: null,
    createdAt: new Date(2026, 0, 1),
    url: `https://media.test/${filename}`,
    thumbUrl: `https://media.test/${filename}`,
  };
}

function setup(items: MediaListItem[]) {
  return render(
    <MediaGrid
      items={items}
      pending={[]}
      selected={new Set()}
      selectable={false}
      loading={false}
      emptyMessage="Nothing here"
      onOpen={vi.fn()}
      onToggle={vi.fn()}
      onCancel={vi.fn()}
      onDismiss={vi.fn()}
    />
  );
}

test("an image tile shows the picture", () => {
  const { container } = setup([item(1, "cat.jpg", "image/jpeg")]);

  expect(container.querySelector("img")?.getAttribute("src")).toBe("https://media.test/cat.jpg");
  expect(container.querySelector("svg")).toBeNull();
});

test("a PDF tile shows a file icon with its extension, not a picture", () => {
  const { container } = setup([item(2, "report.pdf", "application/pdf")]);

  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("svg text")?.textContent).toBe("PDF");
});
