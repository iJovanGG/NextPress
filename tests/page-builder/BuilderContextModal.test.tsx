// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// The server actions are stood in for: what is proved here is what the modal
// shows and what it sends back on OK.
const actions = vi.hoisted(() => ({
  listSimulationRoles: vi.fn(),
  resolveSimulationRole: vi.fn(),
  searchSimulationUsers: vi.fn(),
}));
vi.mock("NextPress/page-builder/actions", () => actions);

const templateActions = vi.hoisted(() => ({ searchTemplatePages: vi.fn(), loadTemplatePage: vi.fn() }));
vi.mock("NextPress/page-builder/templateActions", () => templateActions);

const { default: BuilderContextModal } = await import("NextPress/page-builder/components/BuilderContextModal");

const ADA = { id: "u1", name: "Ada", email: "ada@example.com" };
const HELLO = { id: 4, title: "Hello", pageType: "post", status: "draft" as const };
const HELLO_PART = {
  id: 4,
  title: "Hello",
  slug: "hello",
  authorId: "me",
  pageType: "post",
  status: "draft" as const,
  createdAt: new Date(5),
  meta: {},
};
const EDITOR = { pageType: "post", templateType: "layout" as const };

beforeEach(() => {
  actions.listSimulationRoles.mockResolvedValue([
    { name: "author", label: "Author" },
    { name: "editor", label: "Editor" },
  ]);
  actions.searchSimulationUsers.mockResolvedValue({ allowed: true, users: [ADA], total: 1 });
  templateActions.searchTemplatePages.mockResolvedValue({ pages: [HELLO], total: 1 });
  templateActions.loadTemplatePage.mockResolvedValue(HELLO_PART);
  actions.resolveSimulationRole.mockImplementation(async (role: string, userId?: string) => ({
    userId: userId ?? "",
    role,
    caps: ["edit"],
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function open(props: Partial<React.ComponentProps<typeof BuilderContextModal>> = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(<BuilderContextModal choice={{}} canListUsers onApply={onApply} onClose={onClose} {...props} />);
  await screen.findByRole("option", { name: "Author" });
  return { onApply, onClose };
}

const roleSelect = () => screen.getByLabelText("Role") as HTMLSelectElement;
const userSearch = () => screen.queryByLabelText("User") as HTMLInputElement | null;
const ok = () => screen.getByRole("button", { name: "OK" });

async function pickAda() {
  fireEvent.focus(userSearch()!);
  fireEvent.click(await screen.findByRole("option", { name: /Ada/ }));
}

test("the user search is hidden for Anonymous", async () => {
  await open();

  expect(userSearch()).toBeNull();
});

test("the user search is hidden without ListUsers, also for a role", async () => {
  await open({ canListUsers: false, choice: { user: { userId: "", role: "author", caps: [] } } });

  expect(userSearch()).toBeNull();
});

test("the user search shows for a role when the builder user holds ListUsers", async () => {
  await open();

  fireEvent.change(roleSelect(), { target: { value: "author" } });

  expect(userSearch()).not.toBeNull();
});

test("a refused user search hides the user field and says why", async () => {
  actions.searchSimulationUsers.mockResolvedValue({ allowed: false, users: [], total: 0 });
  await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });

  fireEvent.focus(userSearch()!);

  expect(await screen.findByText(/You can no longer list users/)).toBeTruthy();
  expect(userSearch()).toBeNull();
});

test("each user option shows the name and the email", async () => {
  await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });

  fireEvent.focus(userSearch()!);

  const entry = await screen.findByRole("option", { name: /Ada/ });
  expect(entry.textContent).toContain("Ada");
  expect(entry.textContent).toContain("ada@example.com");
  expect(actions.searchSimulationUsers).toHaveBeenCalledWith("author", "", 1);
});

test("OK sends the resolved user with the selected user id", async () => {
  const { onApply, onClose } = await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });
  await pickAda();

  fireEvent.click(ok());

  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(actions.resolveSimulationRole).toHaveBeenCalledWith("author", "u1");
  expect(onApply).toHaveBeenCalledWith({ user: { userId: "u1", role: "author", caps: ["edit"] }, chosenUser: ADA, page: undefined });
});

test("OK with a role and no selected user keeps the user id empty", async () => {
  const { onApply } = await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });

  fireEvent.click(ok());

  await waitFor(() => expect(onApply).toHaveBeenCalled());
  expect(actions.resolveSimulationRole).toHaveBeenCalledWith("author", undefined);
  expect(onApply).toHaveBeenCalledWith({ user: { userId: "", role: "author", caps: ["edit"] }, chosenUser: undefined, page: undefined });
});

test("a change of the role clears the selected user", async () => {
  await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });
  await pickAda();
  expect(userSearch()!.value).toBe("Ada");

  fireEvent.change(roleSelect(), { target: { value: "editor" } });

  expect(userSearch()!.value).toBe("");
});

test("the modal opens with the last selected user shown", async () => {
  await open({ choice: { user: { userId: "u1", role: "author", caps: ["edit"] }, chosenUser: ADA } });

  expect(roleSelect().value).toBe("author");
  expect(userSearch()!.value).toBe("Ada");
});

test("a failed resolve shows the error and the modal stays open", async () => {
  actions.resolveSimulationRole.mockResolvedValue(undefined);
  const { onApply, onClose } = await open();
  fireEvent.change(roleSelect(), { target: { value: "author" } });
  await pickAda();

  fireEvent.click(ok());

  expect(await screen.findByText("Could not load that role. Try again.")).toBeTruthy();
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test("OK for Anonymous applies no user", async () => {
  const { onApply } = await open({ choice: { user: { userId: "u1", role: "author", caps: [] }, chosenUser: ADA } });
  fireEvent.change(roleSelect(), { target: { value: "" } });

  fireEvent.click(ok());

  expect(onApply).toHaveBeenCalledWith({ user: undefined, chosenUser: undefined, page: undefined });
});

const pageSearch = () => screen.queryByLabelText("Page") as HTMLInputElement | null;

async function pickHello() {
  fireEvent.focus(pageSearch()!);
  fireEvent.click(await screen.findByRole("option", { name: /Hello/ }));
}

test("the page search shows only in the template editor", async () => {
  await open();
  expect(pageSearch()).toBeNull();
  cleanup();

  await open({ templateEditor: EDITOR });
  expect(pageSearch()).not.toBeNull();
});

test("the page search lists the pages of the edited template, each with its type and status under the title", async () => {
  await open({ templateEditor: EDITOR });

  fireEvent.focus(pageSearch()!);

  const entry = await screen.findByRole("option", { name: /Hello/ });
  expect(entry.textContent).toBe("Hellopost · draft");
  expect(templateActions.searchTemplatePages).toHaveBeenCalledWith("layout", "post", "", 1);
});

test("OK loads the selected page and sends its page part", async () => {
  const { onApply, onClose } = await open({ templateEditor: EDITOR });
  await pickHello();

  fireEvent.click(ok());

  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(templateActions.loadTemplatePage).toHaveBeenCalledWith(4);
  expect(onApply).toHaveBeenCalledWith({ user: undefined, chosenUser: undefined, page: HELLO_PART });
});

test("the selected page and the selected user are independent", async () => {
  const { onApply } = await open({ templateEditor: EDITOR });
  fireEvent.change(roleSelect(), { target: { value: "author" } });
  await pickAda();
  await pickHello();

  fireEvent.click(ok());

  await waitFor(() => expect(onApply).toHaveBeenCalled());
  expect(onApply).toHaveBeenCalledWith({ user: { userId: "u1", role: "author", caps: ["edit"] }, chosenUser: ADA, page: HELLO_PART });
});

test("the modal opens with the last selected page shown, and Clear goes back to no page", async () => {
  const { onApply } = await open({ templateEditor: EDITOR, choice: { page: HELLO_PART } });
  expect(pageSearch()!.value).toBe("Hello");

  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  fireEvent.click(ok());

  expect(templateActions.loadTemplatePage).not.toHaveBeenCalled();
  expect(onApply).toHaveBeenCalledWith({ user: undefined, chosenUser: undefined, page: undefined });
});

test("a page that cannot be loaded shows the error and the modal stays open", async () => {
  templateActions.loadTemplatePage.mockResolvedValue(undefined);
  const { onApply, onClose } = await open({ templateEditor: EDITOR });
  await pickHello();

  fireEvent.click(ok());

  expect(await screen.findByText("Could not load that page. Try again.")).toBeTruthy();
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
