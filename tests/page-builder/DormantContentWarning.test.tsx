// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import DormantContentWarning from "NextPress/page-builder/components/DormantContentWarning";

afterEach(cleanup);

const base = {
  regions: [] as string[],
  hasRegion: true,
  hasLayout: true,
  layoutLabel: "Post" as string | undefined,
  hasContent: true,
  onMove: vi.fn(),
  onDismiss: vi.fn(),
};

test("the warning names each missing region and says that Save deletes the content", () => {
  render(<DormantContentWarning {...base} regions={["aside", "banner"]} />);

  expect(screen.getByText(/aside, banner/)).toBeTruthy();
  expect(screen.getByText(/Save deletes it\./)).toBeTruthy();
});

test("the Move content button calls its handler", () => {
  const onMove = vi.fn();
  render(<DormantContentWarning {...base} regions={["aside"]} onMove={onMove} />);

  fireEvent.click(screen.getByRole("button", { name: "Move content" }));

  expect(onMove).toHaveBeenCalledTimes(1);
});

test("the dismiss button calls the handler", () => {
  const onDismiss = vi.fn();
  render(<DormantContentWarning {...base} regions={["aside"]} onDismiss={onDismiss} />);

  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

  expect(onDismiss).toHaveBeenCalledTimes(1);
});

test("nothing shows when the layout has a region and no region is missing", () => {
  const { container } = render(<DormantContentWarning {...base} />);

  expect(container.textContent).toBe("");
});

test("a layout with no region names the layout and says that the stored content stays", () => {
  render(<DormantContentWarning {...base} hasRegion={false} />);

  expect(
    screen.getByText(
      "The page uses the Post layout. That layout has no region that can accept content. Its stored content does not show and stays stored."
    )
  ).toBeTruthy();
});

test("a layout with no region and no stored content gives the first sentence only", () => {
  render(<DormantContentWarning {...base} hasRegion={false} hasContent={false} />);

  expect(
    screen.getByText("The page uses the Post layout. That layout has no region that can accept content.")
  ).toBeTruthy();
});

test("the no-region warnings have the dismiss button and no Move content button", () => {
  render(<DormantContentWarning {...base} hasRegion={false} />);

  expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Move content" })).toBeNull();
});

test("a page with no layout and stored content says the content stays stored", () => {
  render(<DormantContentWarning {...base} hasRegion={false} hasLayout={false} layoutLabel={undefined} />);

  expect(
    screen.getByText("The page has no layout. Its stored content does not show and stays stored.")
  ).toBeTruthy();
});

test("a page with no layout and no stored content says that it has no region for content", () => {
  render(
    <DormantContentWarning {...base} hasRegion={false} hasLayout={false} layoutLabel={undefined} hasContent={false} />
  );

  expect(screen.getByText("The page has no region for content.")).toBeTruthy();
});
