// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BuilderToolbar from "NextPress/page-builder/components/BuilderToolbar";

afterEach(cleanup);

function toolbar(overrides: Partial<React.ComponentProps<typeof BuilderToolbar>> = {}) {
  const noop = () => {};
  return render(
    <BuilderToolbar
      title="Header"
      chosenStatus="draft"
      canPublish
      dirty={false}
      status="idle"
      viewport="desktop"
      onChooseViewport={noop}
      dark={false}
      onToggleDark={noop}
      canUndo={false}
      canRedo={false}
      onUndo={noop}
      onRedo={noop}
      treeOpen={false}
      onToggleTree={noop}
      onOpenContext={noop}
      onOpenSettings={noop}
      onEditTitle={noop}
      onChoose={noop}
      onSave={noop}
      onTrash={noop}
      {...overrides}
    />
  );
}

test("a template editor toolbar has a Settings button before the save button and no Reset to default", () => {
  const onOpenSettings = vi.fn();
  toolbar({ templateEditor: { name: "Header layout", saveLabel: "Save layout" }, onOpenSettings });

  const settings = screen.getByRole("button", { name: "Settings" });
  const save = screen.getByRole("button", { name: "Save layout" });
  expect(settings.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Reset to default" })).toBeNull();

  fireEvent.click(settings);
  expect(onOpenSettings).toHaveBeenCalledTimes(1);
});

test("Publish in the menu stays enabled for a blank title, and is disabled only without the right", () => {
  const { unmount } = toolbar({ title: "" });
  fireEvent.click(screen.getByRole("button", { name: "Choose how to save" }));
  expect((screen.getByRole("menuitem", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(false);
  unmount();

  toolbar({ canPublish: false });
  fireEvent.click(screen.getByRole("button", { name: "Choose how to save" }));
  expect((screen.getByRole("menuitem", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(true);
});

test("a failure shows as one alert with its title, its message and a Dismiss button", () => {
  const onDismissFailure = vi.fn();
  toolbar({ status: "error", failure: { title: "Could not save", message: "The slug is taken." }, onDismissFailure });

  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Could not save");
  expect(alert.textContent).toContain("The slug is taken.");

  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(onDismissFailure).toHaveBeenCalledTimes(1);
});

test("a second failure updates the alert in place", () => {
  const first = { title: "Could not save", message: "The slug is taken." };
  const { rerender } = toolbar({ status: "error", failure: first });
  const element = screen.getByRole("alert");

  const second = { title: "Could not save", message: "Not signed in." };
  rerender(
    <BuilderToolbar
      title="Header"
      chosenStatus="draft"
      canPublish
      dirty={false}
      status="error"
      failure={second}
      viewport="desktop"
      onChooseViewport={() => {}}
      dark={false}
      onToggleDark={() => {}}
      canUndo={false}
      canRedo={false}
      onUndo={() => {}}
      onRedo={() => {}}
      treeOpen={false}
      onToggleTree={() => {}}
      onOpenContext={() => {}}
      onOpenSettings={() => {}}
      onEditTitle={() => {}}
      onChoose={() => {}}
      onSave={() => {}}
      onTrash={() => {}}
    />
  );

  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByRole("alert")).toBe(element);
  expect(element.textContent).toContain("Not signed in.");
});

test("with no failure there is no alert, and the status text says Failed without the message", () => {
  toolbar({ status: "error" });

  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Failed")).toBeTruthy();
});
