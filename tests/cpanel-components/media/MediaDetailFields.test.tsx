// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { MediaDetail } from "NextPress/db/queries/media";
import MediaDetailFields from "NextPress/cpanel-components/media/MediaDetailFields";

afterEach(cleanup);

function detail(filename: string, mimeType: string): MediaDetail {
  return {
    id: 1,
    filename,
    mimeType,
    size: 1000,
    width: null,
    height: null,
    alt: null,
    status: "ready",
    createdAt: new Date(2026, 0, 1),
    url: `https://media.test/${filename}`,
    variants: [],
  };
}

test("a resizable image lists its sizes", () => {
  render(<MediaDetailFields detail={detail("cat.jpg", "image/jpeg")} />);

  expect(screen.getByText("Sizes")).toBeDefined();
  expect(screen.getByText("original")).toBeDefined();
});

test("an application file has a View link to its URL", () => {
  render(<MediaDetailFields detail={detail("report.pdf", "application/pdf")} />);

  const link = screen.getByRole("link", { name: "View" });
  expect(link.getAttribute("href")).toBe("https://media.test/report.pdf");
  expect(link.getAttribute("target")).toBe("_blank");
});

test("an image has no View link next to Copy URL", () => {
  render(<MediaDetailFields detail={detail("cat.jpg", "image/jpeg")} />);

  const row = screen.getByRole("button", { name: "Copy URL" }).parentElement!;
  expect(row.querySelector("a")).toBeNull();
});

test("an application file has its View link next to Copy URL", () => {
  render(<MediaDetailFields detail={detail("report.pdf", "application/pdf")} />);

  const row = screen.getByRole("button", { name: "Copy URL" }).parentElement!;
  expect(row.querySelector("a")?.textContent).toBe("View");
});

test.each([
  ["a PDF", "report.pdf", "application/pdf"],
  ["an SVG", "logo.svg", "image/svg+xml"],
])("%s lists no sizes but keeps its URL", (_name, filename, mimeType) => {
  render(<MediaDetailFields detail={detail(filename, mimeType)} />);

  expect(screen.queryByText("Sizes")).toBeNull();
  expect(screen.queryByText(/No derivatives/)).toBeNull();
  expect(screen.getByLabelText("File URL")).toBeDefined();
});
