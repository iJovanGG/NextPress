import { expect, test } from "vitest";
import { trashConfirmation, unpublishConfirmation } from "NextPress/page-builder/pageConfirmations";

const LOGIN_TRASH_WARNING =
  "This page is the Login page. The trash clears its special type, and the type shows its default content. A restore does not give the type back.";
const LOGIN_UNPUBLISH_WARNING =
  "This page is the Login page. The unpublish clears its special type, and the type shows its default content. A new publish does not give the type back.";

test("the trash of a special page warns that its type is cleared", () => {
  expect(trashConfirmation({ id: 7, dirty: false, specialLabel: "Login" })).toMatchObject({
    title: "Move this page to the trash?",
    warnings: [LOGIN_TRASH_WARNING],
  });
});

test("the trash of a page with no type has no warning", () => {
  expect(trashConfirmation({ id: 7, dirty: true })).not.toHaveProperty("warnings");
});

test("a page that was never saved is discarded, with no warning", () => {
  expect(trashConfirmation({ dirty: true })).toEqual({
    title: "Discard this page?",
    message: "This page was never saved, so nothing of it is kept.",
    confirmLabel: "Discard",
  });
});

test("a save that unpublishes a special page asks first, with the warning", () => {
  expect(unpublishConfirmation({ savedStatus: "published", pageStatus: "draft", specialLabel: "Login" })).toEqual({
    title: "Unpublish this page?",
    message: "The page leaves the public site when it saves.",
    confirmLabel: "Unpublish",
    warnings: [LOGIN_UNPUBLISH_WARNING],
  });
});

test("a save that keeps a special page published does not ask", () => {
  expect(unpublishConfirmation({ savedStatus: "published", pageStatus: "published", specialLabel: "Login" })).toBeUndefined();
});

test("a save of a special page that is not published does not ask", () => {
  expect(unpublishConfirmation({ pageStatus: "draft", specialLabel: "Login" })).toBeUndefined();
});

test("an unpublish of a page with no type does not ask", () => {
  expect(unpublishConfirmation({ savedStatus: "published", pageStatus: "draft" })).toBeUndefined();
});
