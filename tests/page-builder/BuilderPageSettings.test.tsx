// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { PageDocument } from "NextPress/page-builder/hooks/usePageDocument";

vi.mock("NextPress/db/queries/slug", () => ({ slugify: (value: string) => value }));
vi.mock("NextPress/media/actions", () => ({}));
vi.mock("NextPress/page-types/commonPageOptions", () => ({
  URL_PARENT_OPTION: "urlParentId",
  NO_CDN_CACHE_OPTION: "noCdnCache",
}));
vi.mock("NextPress/page-builder/hooks/usePageDocument", () => ({ urlParentPath: () => "" }));

// Server actions: the modal imports them, and they reach the database.
vi.mock("NextPress/page-builder/actions", () => ({
  checkSlugAvailability: vi.fn(),
  loadPageOptionChoices: vi.fn(),
  loadTermChoices: vi.fn(),
  purgePageCdn: vi.fn(async () => ({ queuedWithinSeconds: 12 })),
}));

const { default: BuilderPageSettings } = await import("NextPress/page-builder/components/BuilderPageSettings");

afterEach(cleanup);

const pageDoc = {
  id: 1,
  title: "Home",
  slug: "home",
  meta: {},
  terms: {},
  createRedirectRoute: false,
  pageType: "page",
  fixedUrl: false,
  savedStatus: "draft",
  savedSlug: "home",
  savedUrlParentPath: "",
  setMeta: vi.fn(),
} as unknown as PageDocument;

function open(missingCount: number, onPurge = vi.fn(), onClose = vi.fn()) {
  render(
    <BuilderPageSettings document={pageDoc} onClose={onClose} missingCount={missingCount} onPurge={onPurge} exportContent={() => ""} />
  );
  return { onPurge, onClose };
}

test("the tab row always shows, with General first and Advanced last", () => {
  open(0);

  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["General", "Advanced"]);
});

test("the Advanced tab shows the purge button with the count", () => {
  open(3);

  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));

  expect(screen.getByRole("button", { name: "Remove 3 missing elements" })).toBeTruthy();
  expect(screen.queryByLabelText("Title")).toBeNull();
});

test("the Advanced tab of a saved page shows the delete cache button, and a click says the purge is queued", async () => {
  open(0);

  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete cache" }));

  expect(await screen.findByText("Purge queued. It runs within 12 seconds.")).toBeTruthy();
});

test("the Advanced tab of an unsaved page shows no delete cache button", () => {
  const unsaved = { ...pageDoc, id: undefined } as unknown as PageDocument;
  render(<BuilderPageSettings document={unsaved} onClose={vi.fn()} missingCount={0} onPurge={vi.fn()} exportContent={() => ""} />);

  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));

  expect(screen.queryByRole("button", { name: "Delete cache" })).toBeNull();
});

test("the label is singular for one missing element", () => {
  open(1);

  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));

  expect(screen.getByRole("button", { name: "Remove 1 missing element" })).toBeTruthy();
});

test("the purge button is disabled when no element is missing", () => {
  open(0);

  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));

  const button = screen.getByRole("button", { name: "Remove 0 missing elements" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
});

test("a click on the purge button purges at once, with no confirm and no OK", () => {
  const confirm = vi.spyOn(window, "confirm");
  const { onPurge, onClose } = open(2);
  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));

  fireEvent.click(screen.getByRole("button", { name: "Remove 2 missing elements" }));

  expect(onPurge).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test("Cancel does not call the purge", () => {
  const { onPurge, onClose } = open(2);

  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onPurge).not.toHaveBeenCalled();
});

function openWithDormant(dormantRegions: string[], liveRegions: string[], extra: { openOnAdvanced?: boolean } = {}) {
  const onMoveDormant = vi.fn();
  const onClose = vi.fn();
  render(
    <BuilderPageSettings
      document={pageDoc}
      onClose={onClose}
      missingCount={0}
      onPurge={vi.fn()}
      dormantRegions={dormantRegions}
      liveRegions={liveRegions}
      onMoveDormant={onMoveDormant}
      exportContent={() => ""}
      {...extra}
    />
  );
  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));
  return { onMoveDormant, onClose };
}

test("with one live region a missing region gets a toggle button", () => {
  const { onMoveDormant } = openWithDormant(["aside"], ["main"]);

  const toggle = screen.getByRole("button", { name: "Move aside into main" });
  expect(toggle.getAttribute("aria-pressed")).toBe("false");

  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");

  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  expect(onMoveDormant).not.toHaveBeenCalled();
});

test("OK sends the chosen moves in one call and closes", () => {
  const { onMoveDormant, onClose } = openWithDormant(["aside", "banner"], ["main"]);

  fireEvent.click(screen.getByRole("button", { name: "Move aside into main" }));
  fireEvent.click(screen.getByRole("button", { name: "Move banner into main" }));
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onMoveDormant).toHaveBeenCalledTimes(1);
  expect(onMoveDormant).toHaveBeenCalledWith([
    { from: "aside", to: "main" },
    { from: "banner", to: "main" },
  ]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("Cancel drops the chosen moves", () => {
  const { onMoveDormant } = openWithDormant(["aside"], ["main"]);

  fireEvent.click(screen.getByRole("button", { name: "Move aside into main" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(onMoveDormant).not.toHaveBeenCalled();
});

test("OK with no target chosen sends no move", () => {
  const { onMoveDormant } = openWithDormant(["aside"], ["main"]);

  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onMoveDormant).not.toHaveBeenCalled();
});

test("with several live regions a missing region gets a select that starts at Do not move", () => {
  const { onMoveDormant } = openWithDormant(["aside"], ["main", "footer"]);

  const select = screen.getByLabelText("Move aside into") as HTMLSelectElement;
  expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
    "Do not move",
    "main",
    "footer",
  ]);
  expect(select.value).toBe("");

  fireEvent.click(screen.getByRole("button", { name: "OK" }));
  expect(onMoveDormant).not.toHaveBeenCalled();
});

test("the select sends the chosen region as the target", () => {
  const { onMoveDormant } = openWithDormant(["aside"], ["main", "footer"]);

  fireEvent.change(screen.getByLabelText("Move aside into"), { target: { value: "footer" } });
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onMoveDormant).toHaveBeenCalledWith([{ from: "aside", to: "footer" }]);
});

test("a layout with no region shows no move option", () => {
  openWithDormant(["aside"], []);

  expect(screen.queryByRole("button", { name: /Move aside/ })).toBeNull();
  expect(screen.queryByLabelText(/Move aside/)).toBeNull();
});

test("no missing region with content means no move option", () => {
  openWithDormant([], ["main"]);

  expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
});

test("the modal opens on the Advanced tab when asked", () => {
  render(
    <BuilderPageSettings
      document={pageDoc}
      onClose={vi.fn()}
      missingCount={0}
      onPurge={vi.fn()}
      dormantRegions={["aside"]}
      liveRegions={["main"]}
      onMoveDormant={vi.fn()}
      openOnAdvanced
      exportContent={() => ""}
    />
  );

  expect(screen.getByRole("tab", { name: "Advanced" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("button", { name: "Move aside into main" })).toBeTruthy();
});

const SPECIAL_TYPES = [
  { name: "home", label: "Home" },
  { name: "login", label: "Login" },
];

function openSpecial(
  doc: Partial<PageDocument> = {},
  props: { specialTypes?: typeof SPECIAL_TYPES } = { specialTypes: SPECIAL_TYPES }
) {
  const setMeta = vi.fn();
  const onDefaultContent = vi.fn();
  const onClose = vi.fn();
  render(
    <BuilderPageSettings
      document={{ ...pageDoc, chosenSpecialType: "", ...doc, setMeta } as PageDocument}
      onClose={onClose}
      missingCount={0}
      onPurge={vi.fn()}
      onDefaultContent={onDefaultContent}
      exportContent={() => ""}
      {...props}
    />
  );
  fireEvent.click(screen.getByRole("tab", { name: "Advanced" }));
  return { setMeta, onDefaultContent, onClose };
}

const specialSelect = () => screen.queryByLabelText("Convert to special page") as HTMLSelectElement | null;
const resetButton = () => screen.getByRole("button", { name: "Reset to default content" });

test("the special page select lists None and every type by label, and starts at the chosen type", () => {
  openSpecial({ chosenSpecialType: "login" });

  const select = specialSelect()!;
  expect([...select.options].map((option) => option.textContent)).toEqual(["None", "Home", "Login"]);
  expect(select.value).toBe("login");
});

test("the special page select is not shown without the types or on another page type", () => {
  openSpecial({}, {});
  expect(specialSelect()).toBeNull();
  cleanup();

  openSpecial({ pageType: "blog:post" });
  expect(specialSelect()).toBeNull();
});

test("the select is disabled on a page whose type has no registered default, with a hint", () => {
  openSpecial({ chosenSpecialType: "home", specialType: "home", specialLabel: "Home", keepsSpecialType: true });

  expect(specialSelect()!.disabled).toBe(true);
  expect(screen.getByText("Assign another page to Home first")).toBeTruthy();
});

test("the no CDN cache toggle puts the option into the meta that OK gives back", () => {
  const { setMeta } = openSpecial();

  fireEvent.click(screen.getByLabelText("Do not save this page in the CDN cache"));
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(setMeta).toHaveBeenCalledWith(expect.objectContaining({ meta: { noCdnCache: true } }));
});

test("OK gives the chosen type back, and a type fills an empty page", () => {
  const { setMeta, onDefaultContent } = openSpecial();

  fireEvent.change(specialSelect()!, { target: { value: "login" } });
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(setMeta).toHaveBeenCalledWith(expect.objectContaining({ specialType: "login" }));
  expect(onDefaultContent).toHaveBeenCalledWith({ reset: false, specialType: "login" });
});

test("Cancel drops the chosen type and the marked Reset", () => {
  const { setMeta, onDefaultContent } = openSpecial();

  fireEvent.change(specialSelect()!, { target: { value: "login" } });
  fireEvent.click(resetButton());
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(setMeta).not.toHaveBeenCalled();
  expect(onDefaultContent).not.toHaveBeenCalled();
});

test("Reset shows for a user without the select, and a click marks and unmarks it", () => {
  openSpecial({}, {});

  expect(resetButton().getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(resetButton());
  expect(resetButton().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(resetButton());
  expect(resetButton().getAttribute("aria-pressed")).toBe("false");
});

test("a marked Reset applies on OK with the selected type", () => {
  const { onDefaultContent } = openSpecial({ chosenSpecialType: "home", specialType: "home" });

  fireEvent.change(specialSelect()!, { target: { value: "login" } });
  fireEvent.click(resetButton());
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onDefaultContent).toHaveBeenCalledWith({ reset: true, specialType: "login" });
});

test("a marked Reset uses the stored type for a user without the select", () => {
  const { onDefaultContent, setMeta } = openSpecial({ specialType: "login" }, {});

  fireEvent.click(resetButton());
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onDefaultContent).toHaveBeenCalledWith({ reset: true, specialType: "login" });
  expect(setMeta.mock.calls[0][0]).not.toHaveProperty("specialType");
});

test("a marked Reset with None uses no type", () => {
  const { onDefaultContent } = openSpecial();

  fireEvent.click(resetButton());
  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onDefaultContent).toHaveBeenCalledWith({ reset: true });
});

test("OK with None and no Reset asks for no default", () => {
  const { onDefaultContent } = openSpecial();

  fireEvent.click(screen.getByRole("button", { name: "OK" }));

  expect(onDefaultContent).not.toHaveBeenCalled();
});
