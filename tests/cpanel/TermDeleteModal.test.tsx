// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TermDeleteModal from "../../app/cpanel/(panel)/taxonomies/[name]/TermDeleteModal";
import { PERMANENT_REDIRECT_NOTE } from "NextPress/routing/permanentRedirectNote";

afterEach(cleanup);

function open(routable: boolean) {
  const onConfirm = vi.fn();
  render(<TermDeleteModal title="News" routable={routable} onCancel={vi.fn()} onConfirm={onConfirm} />);
  return onConfirm;
}

test("redirects by default and shows the warning", () => {
  const onConfirm = open(true);

  expect(screen.getByText(PERMANENT_REDIRECT_NOTE)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(onConfirm).toHaveBeenCalledWith(true);
});

test("the switch turns the redirects and the warning off", () => {
  const onConfirm = open(true);

  fireEvent.click(screen.getByRole("switch"));

  expect(screen.queryByText(PERMANENT_REDIRECT_NOTE)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(onConfirm).toHaveBeenCalledWith(false);
});

test("a taxonomy that is not routable has no switch and no redirects", () => {
  const onConfirm = open(false);

  expect(screen.queryByRole("switch")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(onConfirm).toHaveBeenCalledWith(false);
});
