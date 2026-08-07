// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SiteSettingsProvider } from "NextPress/site-options/SiteSettingsProvider";
import type { FormSubmission } from "NextPress/db/queries/formSubmissions";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("../../app/cpanel/(panel)/forms/actions", () => ({
  fetchFormSubmissions: vi.fn(),
  deleteFormSubmissionAction: vi.fn(),
  deleteFormSubmissionsAction: vi.fn(),
  acknowledgeFormSubmissionAction: vi.fn(),
  acknowledgeFormSubmissionsAction: vi.fn(),
}));

const actions = await import("../../app/cpanel/(panel)/forms/actions");

const { default: SubmissionsTable } = await import("../../app/cpanel/(panel)/forms/[id]/submissions/SubmissionsTable");

// As the server lists it: the stored files of a file field turned into links.
const SUBMISSION: FormSubmission = {
  id: 1,
  fields: [
    { name: "name", label: "Name", type: "text", value: "Ana" },
    { name: "email", label: "Email", type: "text", value: "ana@example.com" },
    {
      name: "cv",
      label: "CV",
      type: "fileupload",
      value: [
        { name: "cv.pdf", url: "https://cdn.test/cv.pdf" },
        { name: "letter.pdf", url: "https://cdn.test/letter.pdf" },
      ],
    },
    { name: "photo", label: "Photo", type: "fileupload", value: [] },
  ],
  userName: null,
  submittedBy: "ana@example.com",
  createdAt: new Date("2026-11-20T10:00:00Z"),
  readByDate: null,
  readByName: null,
};

const READ_AT = new Date("2026-11-21T03:00:00Z");

const READ: FormSubmission = { ...SUBMISSION, readByDate: READ_AT, readByName: "Mila" };

const SETTINGS = { dateFormat: "MMMM D, YYYY", timeFormat: "h:mm A", timeZone: "UTC" };

// The browser runs in Tokyo, the site in UTC.
beforeEach(() => {
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...resolvedOptions.call(this), timeZone: "Asia/Tokyo" };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function renderTable(rows: FormSubmission[] = [SUBMISSION]) {
  render(
    <SiteSettingsProvider dateSettings={SETTINGS}>
      <SubmissionsTable formId={3} formName="Contact" initialData={{ rows, total: rows.length }} />
    </SiteSettingsProvider>
  );
}

function openView() {
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  return screen.getByRole("dialog");
}

// The date sits in its own <time> element inside the paragraph.
function paragraphText(text: string) {
  return (_content: string, element: Element | null) => element?.tagName === "P" && element.textContent === text;
}

test("a row shows the local date, the form name and submitted by, but not the field values", () => {
  renderTable();

  const row = screen.getAllByRole("row")[1];
  expect(within(row).getByText("November 20, 2026 7:00 PM")).toBeTruthy();
  expect(within(row).getByText("Contact")).toBeTruthy();
  expect(within(row).getByText("ana@example.com")).toBeTruthy();
  expect(within(row).queryByText("Ana")).toBeNull();
  expect(within(row).queryByRole("link")).toBeNull();
});

test("submitted by shows a dash without an email value, and never the signed-in user", () => {
  renderTable([{ ...SUBMISSION, submittedBy: null, userName: "visitor" }]);

  const row = screen.getAllByRole("row")[1];
  expect(within(row).getByText("—")).toBeTruthy();
  expect(within(row).queryByText("visitor")).toBeNull();
});

function rowButtons(row: HTMLElement): string[] {
  return within(row).getAllByRole("button").map((button) => button.textContent ?? "");
}

// The cells after the checkbox: Date, Form, Submitted by, Acknowledged, and the actions.
function acknowledgedCell(row: HTMLElement): HTMLElement {
  return within(row).getAllByRole("cell")[4];
}

test("an unread row has the Acknowledge button in its own column, then the actions View and Delete", () => {
  renderTable();

  const row = screen.getAllByRole("row")[1];
  expect(rowButtons(acknowledgedCell(row))).toEqual(["Acknowledge"]);
  expect(rowButtons(row)).toEqual(["Acknowledge", "View", "Delete"]);
});

test("an acknowledged row shows Yes in the Acknowledged column, and only View and Delete", () => {
  renderTable([READ]);

  const row = screen.getAllByRole("row")[1];
  expect(acknowledgedCell(row).textContent).toBe("Yes");
  expect(rowButtons(row)).toEqual(["View", "Delete"]);
});

test("the text of an unread row is bold and its buttons are not", () => {
  renderTable([SUBMISSION, { ...READ, id: 2 }]);

  const [, unread, read] = screen.getAllByRole("row");
  expect(unread.className).toContain("font-semibold");
  expect(read.className).not.toContain("font-semibold");
  for (const button of within(unread).getAllByRole("button")) expect(button.className).toContain("font-normal");
});

test("Acknowledge on a row acknowledges that submission and reloads the server page", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionAction).mockResolvedValue({ ok: true, readByDate: READ_AT, readByName: "Mila" });
  renderTable();

  fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));

  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(actions.acknowledgeFormSubmissionAction).toHaveBeenCalledWith(1);
});

test("a failed acknowledge shows the error", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionAction).mockResolvedValue({ ok: false, error: "Not allowed." });
  renderTable();

  fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));

  expect(await screen.findByText("Not allowed.")).toBeTruthy();
});

test("the modal of an unread submission acknowledges it, stays open and shows who and when", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionAction).mockResolvedValue({ ok: true, readByDate: READ_AT, readByName: "Mila" });
  renderTable();

  const dialog = openView();
  fireEvent.click(within(dialog).getByRole("button", { name: "Acknowledge" }));

  expect(await within(dialog).findByText(paragraphText("Acknowledged by Mila, November 21, 2026 12:00 PM"))).toBeTruthy();
  expect(within(dialog).queryByRole("button", { name: "Acknowledge" })).toBeNull();
});

test("a failed acknowledge from the modal shows the error in the modal", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionAction).mockResolvedValue({ ok: false, error: "Not allowed." });
  renderTable();

  const dialog = openView();
  fireEvent.click(within(dialog).getByRole("button", { name: "Acknowledge" }));

  expect(await within(dialog).findByText("Not allowed.")).toBeTruthy();
});

test("the modal of an acknowledged submission shows who and when", () => {
  renderTable([READ]);

  const dialog = openView();
  expect(within(dialog).getByText(paragraphText("Acknowledged by Mila, November 21, 2026 12:00 PM"))).toBeTruthy();
  expect(within(dialog).queryByRole("button", { name: "Acknowledge" })).toBeNull();
});

test("the modal names a deleted reader", () => {
  renderTable([{ ...READ, readByName: null }]);

  expect(within(openView()).getByText(paragraphText("Acknowledged by a deleted user, November 21, 2026 12:00 PM"))).toBeTruthy();
});

test("View opens a modal with the date, the form name, submitted by and each field", () => {
  renderTable();

  const dialog = openView();
  expect(within(dialog).getByText("November 20, 2026 7:00 PM")).toBeTruthy();
  expect(within(dialog).getByText("Contact")).toBeTruthy();
  expect(within(dialog).getAllByText("ana@example.com").length).toBeGreaterThan(0);
  expect(within(dialog).getByText("Name").nextElementSibling?.textContent).toBe("Ana");
  expect(within(dialog).queryByText(/Signed-in user/)).toBeNull();
});

test("the modal shows the signed-in user when one sent the form", () => {
  renderTable([{ ...SUBMISSION, userName: "visitor" }]);

  const dialog = openView();
  expect(within(dialog).getByText("Signed-in user").nextElementSibling?.textContent).toBe("visitor");
});

test("a file field in the modal shows each file name as a link, and an empty one shows a dash", () => {
  renderTable();

  const dialog = openView();
  const links = within(dialog).getAllByRole("link");
  expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["cv.pdf", "https://cdn.test/cv.pdf"],
    ["letter.pdf", "https://cdn.test/letter.pdf"],
  ]);
  expect(links[0].closest("dd")?.textContent).toBe("cv.pdf, letter.pdf");
  expect(within(dialog).getByText("Photo").nextElementSibling?.textContent).toBe("—");
});

test("a private file links to the cpanel route and opens in a new tab, a public file keeps its URL", () => {
  const files = [
    { name: "cv.pdf", url: "https://cdn.test/cv.pdf" },
    { name: "id.pdf", url: "/cpanel/uploads/form/6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f" },
  ];
  const submission = { ...SUBMISSION, fields: [{ name: "cv", label: "CV", type: "fileupload" as const, value: files }] };
  renderTable([submission]);

  const links = within(openView()).getAllByRole("link");

  expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("target")])).toEqual([
    ["cv.pdf", "https://cdn.test/cv.pdf", "_blank"],
    ["id.pdf", "/cpanel/uploads/form/6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f", "_blank"],
  ]);
});

function shownValue(dialog: HTMLElement, label: string): string | null | undefined {
  return within(dialog).getByText(label).nextElementSibling?.textContent;
}

test("the type stored with each field selects its display: site date, site time and local date and time", () => {
  const fields: FormSubmission["fields"] = [
    { name: "day", label: "Day", type: "date", value: "2026-11-26" },
    { name: "at", label: "At", type: "time", value: "14:30" },
    { name: "start", label: "Start", type: "datetime", value: "2026-11-26T14:00:00.000Z" },
    { name: "plain", label: "Plain", type: "text", value: "2026-11-26" },
  ];
  renderTable([{ ...SUBMISSION, fields }]);

  const dialog = openView();
  expect(shownValue(dialog, "Day")).toBe("November 26, 2026");
  expect(shownValue(dialog, "At")).toBe("2:30 PM");
  // The browser runs in Tokyo.
  expect(shownValue(dialog, "Start")).toBe("November 26, 2026 11:00 PM");
  expect(shownValue(dialog, "Plain")).toBe("2026-11-26");
});

test("a value that does not fit its stored type shows as text", () => {
  const fields: FormSubmission["fields"] = [
    { name: "day", label: "Day", type: "date", value: "soon" },
    { name: "at", label: "At", type: "time", value: 5 },
    { name: "start", label: "Start", type: "datetime", value: 42 },
    { name: "late", label: "Late", type: "datetime", value: "later" },
    { name: "cv", label: "CV", type: "fileupload", value: "cv.pdf" },
  ];
  renderTable([{ ...SUBMISSION, fields }]);

  const dialog = openView();
  expect(shownValue(dialog, "Day")).toBe("soon");
  expect(shownValue(dialog, "At")).toBe("5");
  expect(shownValue(dialog, "Start")).toBe("42");
  expect(shownValue(dialog, "Late")).toBe("later");
  expect(shownValue(dialog, "CV")).toBe("cv.pdf");
});

test("Close closes the modal", () => {
  renderTable();

  const dialog = openView();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

function checkboxOfRow(index: number): HTMLInputElement {
  return within(screen.getAllByRole("row")[index]).getByRole("checkbox") as HTMLInputElement;
}

function executeBulk(label: string) {
  fireEvent.change(screen.getByRole("combobox", { name: "Bulk actions" }), { target: { value: label } });
  fireEvent.click(screen.getByRole("button", { name: "Execute" }));
}

function executeAcknowledge() {
  executeBulk("Acknowledge");
}

test("read and unread rows alike can be selected", () => {
  renderTable([SUBMISSION, { ...READ, id: 2 }]);

  expect(checkboxOfRow(1).disabled).toBe(false);
  expect(checkboxOfRow(2).disabled).toBe(false);
  expect(checkboxOfRow(2).title).toBe("");
});

test("the bulk Delete asks first, then deletes the checked ids in one call and reloads the server page", async () => {
  vi.mocked(actions.deleteFormSubmissionsAction).mockResolvedValue({ ok: true });
  renderTable([SUBMISSION, { ...READ, id: 2 }, { ...SUBMISSION, id: 3 }]);

  fireEvent.click(checkboxOfRow(2));
  fireEvent.click(checkboxOfRow(3));
  executeBulk("Delete");

  const dialog = await screen.findByRole("alertdialog");
  expect(within(dialog).getByText("Delete 2 submissions? This cannot be undone.")).toBeTruthy();
  expect(actions.deleteFormSubmissionsAction).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(actions.deleteFormSubmissionsAction).toHaveBeenCalledTimes(1);
  expect(actions.deleteFormSubmissionsAction).toHaveBeenCalledWith([2, 3]);
});

test("Cancel in the bulk Delete dialog deletes nothing and keeps the selection", async () => {
  renderTable();

  fireEvent.click(checkboxOfRow(1));
  executeBulk("Delete");
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(actions.deleteFormSubmissionsAction).not.toHaveBeenCalled();
  expect(checkboxOfRow(1).checked).toBe(true);
});

test("the bulk Acknowledge sends the checked ids in one call and reloads the server page", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionsAction).mockResolvedValue({ ok: true });
  renderTable([SUBMISSION, { ...SUBMISSION, id: 2 }, { ...SUBMISSION, id: 3 }]);

  fireEvent.click(checkboxOfRow(1));
  fireEvent.click(checkboxOfRow(3));
  executeAcknowledge();

  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(actions.acknowledgeFormSubmissionsAction).toHaveBeenCalledTimes(1);
  expect(actions.acknowledgeFormSubmissionsAction).toHaveBeenCalledWith([1, 3]);
  expect(actions.acknowledgeFormSubmissionAction).not.toHaveBeenCalled();
});

test("a failed bulk acknowledge shows the error and keeps the selection", async () => {
  vi.mocked(actions.acknowledgeFormSubmissionsAction).mockResolvedValue({ ok: false, error: "Not allowed." });
  renderTable();

  fireEvent.click(checkboxOfRow(1));
  executeAcknowledge();

  expect(await screen.findByText("Not allowed.")).toBeTruthy();
  expect(checkboxOfRow(1).checked).toBe(true);
});
