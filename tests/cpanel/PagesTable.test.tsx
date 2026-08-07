// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PageTableRow } from "../../app/cpanel/(panel)/pages/pageList";
import type { PageActionResult } from "../../app/cpanel/(panel)/pages/pageActionTypes";

const navigation = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/cpanel/pages/page",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => navigation.params,
}));

// Server actions: the table imports them, and they reach the database.
const deleteActions = vi.hoisted(() => ({
  trashPages: vi.fn(async (): Promise<PageActionResult> => ({ ok: true })),
  restorePages: vi.fn(async (): Promise<PageActionResult> => ({ ok: true })),
  draftPages: vi.fn(async (): Promise<PageActionResult> => ({ ok: true })),
  purgePages: vi.fn(async (): Promise<PageActionResult> => ({ ok: true })),
}));
vi.mock("../../app/cpanel/(panel)/pages/deleteActions", () => deleteActions);
const pageActions = vi.hoisted(() => ({
  fetchPages: vi.fn(async (): Promise<{ rows: PageTableRow[]; total: number }> => ({ rows: [], total: 0 })),
}));
vi.mock("../../app/cpanel/(panel)/pages/actions", () => pageActions);

const { default: PagesTable } = await import("../../app/cpanel/(panel)/pages/PagesTable");

function row(id: number, title: string, fields: Partial<PageTableRow> = {}): PageTableRow {
  return {
    id,
    slug: title.toLowerCase(),
    path: title.toLowerCase(),
    title,
    status: "published",
    authorName: "Admin",
    authorEmail: "admin@example.test",
    updatedAt: "2026-11-11T10:00:00.000Z",
    ...fields,
  };
}

const ROWS = [
  row(1, "About"),
  row(2, "Sign in", { specialLabel: "Login" }),
  row(3, "Start", { specialLabel: "Home", keepsSpecialType: true }),
];

beforeEach(() => {
  vi.clearAllMocks();
  navigation.params = new URLSearchParams();
  render(<PagesTable pageType="page" initialData={{ rows: ROWS, total: ROWS.length }} />);
});

afterEach(cleanup);

function trashOf(title: string) {
  const tableRow = screen.getByText(title).closest("tr")!;
  return within(tableRow).getByRole("button", { name: "Trash" });
}

test("Trash asks first, and Cancel trashes nothing", () => {
  fireEvent.click(trashOf("About"));

  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText('You can restore "About" from the trash.')).toBeTruthy();
  expect(within(dialog).queryByText(/special type/)).toBeNull();

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(deleteActions.trashPages).not.toHaveBeenCalled();
});

test("the Trash dialog of a special page warns that its type is cleared", async () => {
  fireEvent.click(trashOf("Sign in"));

  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText(/This page is the Login page\. The trash clears its special type/)).toBeTruthy();

  fireEvent.click(within(dialog).getByRole("button", { name: "Move to trash" }));
  await waitFor(() => expect(deleteActions.trashPages).toHaveBeenCalledWith([2]));
});

test("a page whose type must keep its page cannot be trashed", () => {
  const trash = trashOf("Start") as HTMLButtonElement;

  expect(trash.disabled).toBe(true);
  expect(trash.title).toBe("This page is the Home page. Assign another page first.");
});

function checkboxOf(title: string) {
  const tableRow = screen.getByText(title).closest("tr")!;
  return within(tableRow).getByRole("checkbox") as HTMLInputElement;
}

function selectAll() {
  return screen.getByRole("checkbox", { name: "Select all" }) as HTMLInputElement;
}

// Chooses the action in the bulk bar and presses Execute.
function execute(label: string) {
  const select = screen.getByRole("combobox", { name: "Bulk actions" });
  fireEvent.change(select, { target: { value: label } });
  fireEvent.click(screen.getByRole("button", { name: "Execute" }));
}

test("the bulk bar shows below the table at all times, and the count only while a row is checked", () => {
  expect(screen.getAllByRole("combobox", { name: "Bulk actions" })).toHaveLength(1);
  expect(screen.queryByText(/selected/)).toBeNull();

  fireEvent.click(checkboxOf("About"));
  expect(screen.getByText("1 selected")).toBeTruthy();

  fireEvent.click(checkboxOf("About"));
  expect(screen.queryByText(/selected/)).toBeNull();
});

test("a page whose type must keep its page cannot be selected", () => {
  const checkbox = checkboxOf("Start");

  expect(checkbox.disabled).toBe(true);
  expect(checkbox.title).toBe("This page is the Home page. Assign another page first.");
});

test("Select all checks every selectable row, and a second click clears them", () => {
  fireEvent.click(selectAll());
  expect(checkboxOf("About").checked).toBe(true);
  expect(checkboxOf("Sign in").checked).toBe(true);
  expect(checkboxOf("Start").checked).toBe(false);
  expect(screen.getByText("2 selected")).toBeTruthy();

  fireEvent.click(selectAll());
  expect(screen.queryByText(/selected/)).toBeNull();
});

test("Execute stays disabled until a row is checked and an action is chosen", () => {
  const button = screen.getByRole("button", { name: "Execute" }) as HTMLButtonElement;
  fireEvent.change(screen.getByRole("combobox", { name: "Bulk actions" }), { target: { value: "Move to trash" } });
  expect(button.disabled).toBe(true);

  fireEvent.click(checkboxOf("About"));
  expect(button.disabled).toBe(false);
});

test("bulk Move to trash asks first, warns for each special page, and Cancel keeps the selection", () => {
  fireEvent.click(selectAll());
  execute("Move to trash");

  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText("Move 2 page(s) to the trash?")).toBeTruthy();
  expect(within(dialog).getByText("You can restore them from the trash.")).toBeTruthy();
  expect(within(dialog).getAllByText(/The trash clears its special type/)).toHaveLength(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(deleteActions.trashPages).not.toHaveBeenCalled();
  expect(screen.getByText("2 selected")).toBeTruthy();
});

test("bulk Move to trash sends the selected ids and clears the selection", async () => {
  fireEvent.click(selectAll());
  execute("Move to trash");
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Move to trash" }));

  await waitFor(() => expect(deleteActions.trashPages).toHaveBeenCalledWith([1, 2]));
  await waitFor(() => expect(screen.queryByText(/selected/)).toBeNull());
});

test("a failed bulk action shows its error and keeps the selection", async () => {
  deleteActions.trashPages.mockResolvedValueOnce({
    ok: false,
    error: '"About": You cannot delete that page. No page was changed.',
  });
  fireEvent.click(checkboxOf("About"));
  execute("Move to trash");
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Move to trash" }));

  expect(await screen.findByText('"About": You cannot delete that page. No page was changed.')).toBeTruthy();
  expect(screen.getByText("1 selected")).toBeTruthy();
});

const TRASHED = [row(4, "Old", { status: "trash" }), row(5, "Older", { status: "trash", specialLabel: "Login" })];

// The trash view fetches its rows, because the server page is the unfiltered one.
async function renderTrashView() {
  cleanup();
  navigation.params = new URLSearchParams("status=trash");
  pageActions.fetchPages.mockResolvedValue({ rows: TRASHED, total: TRASHED.length });
  render(<PagesTable pageType="page" initialData={{ rows: ROWS, total: ROWS.length }} />);
  await screen.findByText("Older");
}

function bulkOptions() {
  const select = screen.getByRole("combobox", { name: "Bulk actions" });
  return within(select).getAllByRole("option").map((option) => option.textContent);
}

test("the list without a status filter offers Move to trash and Convert to draft", () => {
  fireEvent.click(checkboxOf("About"));
  expect(bulkOptions()).toEqual(["Bulk actions", "Move to trash", "Convert to draft"]);
});

async function renderStatusView(status: string, rows: PageTableRow[]) {
  cleanup();
  navigation.params = new URLSearchParams(`status=${status}`);
  pageActions.fetchPages.mockResolvedValue({ rows, total: rows.length });
  render(<PagesTable pageType="page" initialData={{ rows: ROWS, total: ROWS.length }} />);
  await screen.findByText(rows[0].title);
}

test("the Published list offers Move to trash and Convert to draft", async () => {
  await renderStatusView("published", [row(6, "Live")]);
  fireEvent.click(checkboxOf("Live"));
  expect(bulkOptions()).toEqual(["Bulk actions", "Move to trash", "Convert to draft"]);
});

test("the Draft list offers only Move to trash", async () => {
  await renderStatusView("draft", [row(7, "Notes", { status: "draft" })]);
  fireEvent.click(checkboxOf("Notes"));
  expect(bulkOptions()).toEqual(["Bulk actions", "Move to trash"]);
});

test("bulk Convert to draft asks first, warns for each special page, and Cancel keeps the selection", () => {
  fireEvent.click(selectAll());
  execute("Convert to draft");

  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText("Convert 2 page(s) to draft?")).toBeTruthy();
  expect(within(dialog).getByText("The pages leave the public site and all menus.")).toBeTruthy();
  expect(within(dialog).getAllByText(/The unpublish clears its special type/)).toHaveLength(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(deleteActions.draftPages).not.toHaveBeenCalled();
  expect(screen.getByText("2 selected")).toBeTruthy();
});

test("bulk Convert to draft sends the selected ids after the confirmation", async () => {
  fireEvent.click(selectAll());
  execute("Convert to draft");
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Convert to draft" }));

  await waitFor(() => expect(deleteActions.draftPages).toHaveBeenCalledWith([1, 2]));
});

test("bulk Restore in the trash view runs at once with the selected ids", async () => {
  await renderTrashView();
  fireEvent.click(selectAll());
  execute("Restore");

  expect(screen.queryByRole("alertdialog")).toBeNull();
  await waitFor(() => expect(deleteActions.restorePages).toHaveBeenCalledWith([4, 5]));
});

test("the trash view offers Restore and Delete permanently", async () => {
  await renderTrashView();
  fireEvent.click(checkboxOf("Old"));
  expect(bulkOptions()).toEqual(["Bulk actions", "Restore", "Delete permanently"]);
});

test("bulk Delete permanently asks first, and Cancel keeps the selection", async () => {
  await renderTrashView();
  fireEvent.click(selectAll());
  execute("Delete permanently");

  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByText("Permanently delete 2 page(s)?")).toBeTruthy();
  expect(within(dialog).getByText("This cannot be undone.")).toBeTruthy();

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(deleteActions.purgePages).not.toHaveBeenCalled();
  expect(screen.getByText("2 selected")).toBeTruthy();
});

test("bulk Delete permanently sends the selected ids after the confirmation", async () => {
  await renderTrashView();
  fireEvent.click(selectAll());
  execute("Delete permanently");
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete permanently" }));

  await waitFor(() => expect(deleteActions.purgePages).toHaveBeenCalledWith([4, 5]));
});
