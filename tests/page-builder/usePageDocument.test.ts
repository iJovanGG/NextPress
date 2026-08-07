// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { BuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";

// The two server actions are stood in for, the way the upload module is in
// tests/media/uploadQueue.test.ts. What is proved here is the save shape a
// region count selects, and that the badge stops claiming "saved" once
// something has been edited.
const actions = vi.hoisted(() => ({
  loadPage: vi.fn(),
  savePage: vi.fn(),
}));

const saveTemplate = vi.fn();

vi.mock("NextPress/page-builder/actions", () => actions);

const { usePageDocument } = await import(
  "NextPress/page-builder/hooks/usePageDocument"
);

function node(elementId: string, children: CanvasNode[] = []): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children };
}

// A named region, which is what extractRegions actually looks for.
function region(name: string, children: CanvasNode[] = []): CanvasNode {
  return {
    key: `${name}-key`,
    elementId: REGION_ELEMENT_ID,
    props: {},
    settings: { name },
    children,
  };
}

const replaceTree = vi.fn();
const endMerge = vi.fn();

function builder(tree: CanvasNode[] = [], styles: StyleMap = {}): BuilderManager {
  return { tree, styles, dormant: {}, replaceTree, endMerge } as unknown as BuilderManager;
}

const STYLES: StyleMap = { viewports: { desktop: { "row-key": { padding: { value: { default: { top: 4 } } } } } } };

function savedPage(overrides: Record<string, unknown> = {}) {
  return {
    ok: true as const,
    page: {
      id: 7,
      slug: "about",
      title: "About",
      status: "draft",
      authorId: "author",
      createdAt: new Date(2026, 0, 1),
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.savePage.mockResolvedValue(savedPage());
  saveTemplate.mockResolvedValue({ ok: true });
});

test("an undefined id has never been saved, so nothing is fetched", () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  expect(actions.loadPage).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
});

test("a stored page starts loading and settles to idle once it arrives", async () => {
  actions.loadPage.mockResolvedValue({
    id: 7,
    tree: [node("container")],
    title: "About",
    slug: "about",
    status: "draft",
    meta: {},
    terms: {},
    pageType: "page",
    authorId: "author",
    createdAt: new Date(2026, 0, 1),
    hasLayout: true,
    dormantContent: {},
    styleSettings: STYLES,
  });

  const { result } = renderHook(() => usePageDocument(builder(), 7));

  expect(result.current.status).toBe("loading");

  await waitFor(() => expect(result.current.status).toBe("idle"));
  expect(result.current.title).toBe("About");
  expect(replaceTree).toHaveBeenCalledWith([node("container")], STYLES, {});
});

test("a page that no longer exists reports the error rather than sitting on loading", async () => {
  actions.loadPage.mockResolvedValue(undefined);

  const { result } = renderHook(() => usePageDocument(builder(), 7));

  await waitFor(() => expect(result.current.status).toBe("error"));
  expect(result.current.error).toMatch(/no longer exists/);
});

test("a load that rejects reports the error", async () => {
  actions.loadPage.mockRejectedValue(new Error("offline"));

  const { result } = renderHook(() => usePageDocument(builder(), 7));

  await waitFor(() => expect(result.current.status).toBe("error"));
});

test("a single region stores its children without the layout around it", async () => {
  const body = [node("container", [node("container")])];
  const tree = [node("core:header"), region("main", body), node("core:footer")];
  const { result } = renderHook(() =>
    usePageDocument(builder(tree), undefined, {
      pageType: "page",
      authorId: "author",
    })
  );

  await act(async () => void (await result.current.save()));

  expect(actions.savePage.mock.calls[0][0].content).toEqual(body);
});

test("a page whose layout has no region saves no content", async () => {
  const tree = [node("container")];
  const { result } = renderHook(() =>
    usePageDocument(builder(tree), undefined, {
      pageType: "page",
      authorId: "author",
    })
  );

  await act(async () => void (await result.current.save()));

  expect(actions.savePage.mock.calls[0][0].content).toEqual([]);
});

test("several regions store the map, so a multi-region template does not collapse on load", async () => {
  const tree = [region("main", [node("container")]), region("aside", [node("text")])];
  const { result } = renderHook(() =>
    usePageDocument(builder(tree), undefined, {
      pageType: "page",
      authorId: "author",
    })
  );

  await act(async () => void (await result.current.save()));

  expect(actions.savePage.mock.calls[0][0].content).toEqual({
    main: [node("container")],
    aside: [node("text")],
  });
});

test("setMeta demotes a saved status to idle, so the badge stops claiming saved", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  await act(async () => void (await result.current.save()));
  expect(result.current.status).toBe("saved");

  act(() =>
    result.current.setMeta({ title: "Renamed", slug: "renamed" })
  );

  expect(result.current.status).toBe("idle");
  expect(result.current.title).toBe("Renamed");
});

test("setMeta leaves an error status alone -- only a saved badge is stale", async () => {
  actions.savePage.mockResolvedValue({ ok: false, error: "slug taken" });

  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  await act(async () => void (await result.current.save()));
  expect(result.current.status).toBe("error");

  act(() =>
    result.current.setMeta({ title: "T", slug: "s" })
  );

  expect(result.current.status).toBe("error");
});

test("a refused save reports the action's reason", async () => {
  actions.savePage.mockResolvedValue({ ok: false, error: "slug taken" });

  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  await act(async () => void (await result.current.save()));

  expect(result.current.status).toBe("error");
  expect(result.current.error).toBe("slug taken");
});

test("dismissing the error clears it, and a later refused save reports it again", async () => {
  actions.savePage.mockResolvedValue({ ok: false, error: "slug taken" });
  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  await act(async () => void (await result.current.save()));

  act(() => result.current.dismissError());

  expect(result.current.error).toBeUndefined();
  expect(result.current.status).toBe("idle");

  await act(async () => void (await result.current.save()));

  expect(result.current.error).toBe("slug taken");
  expect(result.current.status).toBe("error");
});

test("a save that succeeds after a refused one clears the error", async () => {
  actions.savePage.mockResolvedValueOnce({ ok: false, error: "slug taken" });
  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  await act(async () => void (await result.current.save()));

  await act(async () => void (await result.current.save()));

  expect(result.current.error).toBeUndefined();
  expect(result.current.status).toBe("saved");
});

test("a save that throws reports an error rather than sitting on saving", async () => {
  actions.savePage.mockRejectedValue(new Error("offline"));

  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  await act(async () => void (await result.current.save()));

  expect(result.current.status).toBe("error");
});

test("the first save adopts the id the record was created with", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  expect(result.current.id).toBeUndefined();

  await act(async () => void (await result.current.save()));

  expect(result.current.id).toBe(7);
  expect(result.current.savedSlug).toBe("about");
});

test("publishing passes the target status rather than the stored one", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  await act(async () => void (await result.current.save("published")));

  expect(actions.savePage.mock.calls[0][0].status).toBe("published");
});

function storedPage(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    tree: [node("container")],
    title: "About",
    slug: "about",
    status: "published",
    meta: {},
    terms: {},
    pageType: "page",
    authorId: "author",
    createdAt: new Date(2026, 0, 1),
    hasLayout: true,
    hasRegion: true,
    hasStoredContent: true,
    dormantContent: {},
    styleSettings: {},
    ...overrides,
  };
}

test("a loaded page hands the content of the regions its layout lacks to the builder", async () => {
  const aside = [node("core:image")];
  actions.loadPage.mockResolvedValue(storedPage({ dormantContent: { aside } }));

  const { result } = renderHook(() => usePageDocument(builder(), 7));
  await waitFor(() => expect(result.current.status).toBe("idle"));

  expect(replaceTree).toHaveBeenCalledWith([node("container")], {}, { aside });
});

test("a loaded page exposes the layout label, the region flag, and the stored content flag", async () => {
  actions.loadPage.mockResolvedValue(
    storedPage({ hasLayout: true, hasRegion: false, hasStoredContent: false, layoutLabel: "Post" })
  );

  const { result } = renderHook(() => usePageDocument(builder(), 7));
  await waitFor(() => expect(result.current.status).toBe("idle"));

  expect(result.current.hasRegion).toBe(false);
  expect(result.current.layoutLabel).toBe("Post");
  expect(result.current.hasStoredContent).toBe(false);
});

test("a new page takes the layout values that the route supplied", () => {
  const { result } = renderHook(() =>
    usePageDocument(builder(), undefined, {
      pageType: "page",
      authorId: "author",
      hasLayout: true,
      hasRegion: false,
      layoutLabel: "Page",
    })
  );

  expect(result.current.hasLayout).toBe(true);
  expect(result.current.hasRegion).toBe(false);
  expect(result.current.layoutLabel).toBe("Page");
  expect(result.current.hasStoredContent).toBe(false);
});

test("a loaded page keeps its stored status and the same status chosen", async () => {
  actions.loadPage.mockResolvedValue(storedPage());

  const { result } = renderHook(() => usePageDocument(builder(), 7));
  await waitFor(() => expect(result.current.status).toBe("idle"));

  expect(result.current.savedStatus).toBe("published");
  expect(result.current.pageStatus).toBe("published");
});

test("a trashed page loads with Draft chosen, since Trash would do nothing", async () => {
  actions.loadPage.mockResolvedValue(storedPage({ status: "trash" }));

  const { result } = renderHook(() => usePageDocument(builder(), 7));
  await waitFor(() => expect(result.current.status).toBe("idle"));

  expect(result.current.savedStatus).toBe("trash");
  expect(result.current.pageStatus).toBe("draft");
  expect(result.current.dirty).toBe(false);
});

test("a new page has no stored status until its first save", async () => {
  actions.savePage.mockResolvedValue(savedPage({ status: "draft" }));

  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  expect(result.current.savedStatus).toBeUndefined();

  act(() => result.current.chooseStatus("draft"));
  await act(async () => void (await result.current.save()));

  expect(actions.savePage.mock.calls[0][0].status).toBe("draft");
  expect(result.current.savedStatus).toBe("draft");
});

test("a blank title keeps a chosen Publish", () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  act(() => result.current.chooseStatus("published"));
  act(() => result.current.setMeta({ title: "", slug: "" }));

  expect(result.current.pageStatus).toBe("published");
});

test("a new page starts as Publish for a user who may publish, and as Draft for one who may not", () => {
  const start = { pageType: "post", authorId: "a" };
  const allowed = renderHook(() => usePageDocument(builder(), undefined, { ...start, canPublish: true }));
  const refused = renderHook(() => usePageDocument(builder(), undefined, { ...start, canPublish: false }));

  expect(allowed.result.current.pageStatus).toBe("published");
  expect(refused.result.current.pageStatus).toBe("draft");
});

test("a fresh page is clean; an edit makes it dirty; undoing the edit cleans it", () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  expect(result.current.dirty).toBe(false);

  act(() => result.current.setMeta({ title: "Draft title", slug: "" }));
  expect(result.current.dirty).toBe(true);

  act(() => result.current.setMeta({ title: "", slug: "" }));
  expect(result.current.dirty).toBe(false);
});

test("choosing another status is not an unsaved change -- only the button's mode", () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  act(() => result.current.chooseStatus("trash"));

  expect(result.current.dirty).toBe(false);
});

test("a tree change is an unsaved change, and markClean takes it as the baseline", () => {
  const { result, rerender } = renderHook(
    ({ tree }) => usePageDocument(builder(tree), undefined),
    { initialProps: { tree: [] as CanvasNode[] } }
  );

  rerender({ tree: [node("container")] });
  expect(result.current.dirty).toBe(true);

  act(() => result.current.markClean());
  expect(result.current.dirty).toBe(false);
});

test("a save sends the style map", async () => {
  const { result } = renderHook(() => usePageDocument(builder([node("container")], STYLES), undefined));

  await act(async () => void (await result.current.save()));

  expect(actions.savePage.mock.calls[0][0].styleSettings).toEqual(STYLES);
});

test("a style change is an unsaved change", () => {
  const { result, rerender } = renderHook(
    ({ styles }) => usePageDocument(builder([], styles), undefined),
    { initialProps: { styles: {} as StyleMap } }
  );

  rerender({ styles: STYLES });
  expect(result.current.dirty).toBe(true);
});

test("a save cleans the page with the values the server settled", async () => {
  actions.savePage.mockResolvedValue(savedPage({ slug: "generated-slug" }));

  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  act(() => result.current.setMeta({ title: "About", slug: "" }));
  expect(result.current.dirty).toBe(true);

  await act(async () => void (await result.current.save()));

  expect(result.current.slug).toBe("generated-slug");
  expect(result.current.dirty).toBe(false);
});

test("an edit made while a save runs stays unsaved", async () => {
  let finish: (value: unknown) => void = () => {};
  actions.savePage.mockReturnValue(new Promise((resolve) => (finish = resolve)));

  const { result, rerender } = renderHook(
    ({ tree }) => usePageDocument(builder(tree), undefined),
    { initialProps: { tree: [node("container")] } }
  );

  let saving: Promise<unknown> = Promise.resolve();
  act(() => {
    saving = result.current.save();
  });
  rerender({ tree: [node("container"), node("container")] });

  await act(async () => {
    finish(savedPage({ title: "", slug: "about" }));
    await saving;
  });

  expect(result.current.status).toBe("saved");
  expect(result.current.dirty).toBe(true);
});

test("Saved goes back to idle after three seconds", async () => {
  vi.useFakeTimers();
  try {
    const { result } = renderHook(() => usePageDocument(builder(), undefined));

    await act(async () => void (await result.current.save()));
    expect(result.current.status).toBe("saved");

    act(() => vi.advanceTimersByTime(2999));
    expect(result.current.status).toBe("saved");

    act(() => vi.advanceTimersByTime(1));
    expect(result.current.status).toBe("idle");
  } finally {
    vi.useRealTimers();
  }
});

test("in template mode nothing is fetched and the document starts idle", () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined, undefined, { pageType: "post", save: saveTemplate }));

  expect(actions.loadPage).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
});

test("in template mode a save goes to the template's action with the whole tree and styles", async () => {
  const tree = [region("main"), node("core:footer")];
  const { result } = renderHook(() => usePageDocument(builder(tree, STYLES), undefined, undefined, { pageType: "post", save: saveTemplate }));

  await act(async () => {
    await result.current.save();
  });

  expect(saveTemplate).toHaveBeenCalledWith({ pageType: "post", content: tree, styleSettings: STYLES });
  expect(actions.savePage).not.toHaveBeenCalled();
  expect(result.current.status).toBe("saved");
});

test("in template mode a refused save reports the error", async () => {
  saveTemplate.mockResolvedValue({ ok: false, error: "Not allowed." });
  const { result } = renderHook(() => usePageDocument(builder(), undefined, undefined, { pageType: "post", save: saveTemplate }));

  await act(async () => {
    await result.current.save();
  });

  expect(result.current.status).toBe("error");
  expect(result.current.error).toBe("Not allowed.");
});

test("a save ends the merge of setting edits before the request", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));
  actions.savePage.mockImplementation(async () => {
    expect(endMerge).toHaveBeenCalledTimes(1);
    return savedPage();
  });

  await act(async () => void (await result.current.save()));
  expect(endMerge).toHaveBeenCalledTimes(1);
});

test("in template mode a save ends the merge before the request", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined, undefined, { pageType: "post", save: saveTemplate }));
  saveTemplate.mockImplementation(async () => {
    expect(endMerge).toHaveBeenCalledTimes(1);
    return { ok: true };
  });

  await act(async () => void (await result.current.save()));
  expect(endMerge).toHaveBeenCalledTimes(1);
});

test("a loaded page whose layout has no region still reports a layout", async () => {
  actions.loadPage.mockResolvedValue(storedPage({ hasLayout: true }));

  const { result } = renderHook(() => usePageDocument(builder(), 7));
  await waitFor(() => expect(result.current.status).toBe("idle"));

  expect(result.current.hasLayout).toBe(true);
});

test("a stored page takes its template name and special type from the page load", async () => {
  actions.loadPage.mockResolvedValue(storedPage({ templateName: "page", specialType: "404" }));

  const { result } = renderHook(() => usePageDocument(builder(), 7));

  await waitFor(() => expect(result.current.status).toBe("idle"));
  expect(result.current.templateName).toBe("page");
  expect(result.current.specialType).toBe("404");
});

test("a stored page with neither field leaves them undefined", async () => {
  actions.loadPage.mockResolvedValue(storedPage());

  const { result } = renderHook(() => usePageDocument(builder(), 7));

  await waitFor(() => expect(result.current.status).toBe("idle"));
  expect(result.current.templateName).toBeUndefined();
  expect(result.current.specialType).toBeUndefined();
});

test("a new page starts with the template name that the route resolved for its type", () => {
  const { result } = renderHook(() =>
    usePageDocument(builder(), undefined, { pageType: "post", authorId: "a", templateName: "page" })
  );

  expect(result.current.templateName).toBe("page");
  expect(result.current.specialType).toBeUndefined();
});

test("a template editor starts with the template name that the route resolved", () => {
  const { result } = renderHook(() =>
    usePageDocument(builder(), undefined, undefined, { pageType: "post", templateName: "post", save: saveTemplate })
  );

  expect(result.current.templateName).toBe("post");
});

test("the special type is sent only after the select changed", async () => {
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  act(() => result.current.setMeta({ title: "T", slug: "t", specialType: "" }));
  await act(async () => void (await result.current.save()));
  expect(actions.savePage.mock.calls[0][0]).not.toHaveProperty("specialType");

  act(() => result.current.setMeta({ title: "T", slug: "t", specialType: "login" }));
  expect(result.current.chosenSpecialType).toBe("login");
  await act(async () => void (await result.current.save()));
  expect(actions.savePage.mock.calls[1][0].specialType).toBe("login");
});

test("a refused type keeps the new id, shows the message and stays chosen for the next save", async () => {
  const message = "The content is saved, but the page must be published to become the Login page.";
  actions.savePage.mockResolvedValue({ ...savedPage({ id: 9 }), specialTypeError: message });
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  act(() => result.current.setMeta({ title: "T", slug: "t", specialType: "login" }));
  await act(async () => void (await result.current.save()));

  expect(result.current.id).toBe(9);
  expect(result.current.status).toBe("error");
  expect(result.current.error).toBe(message);
  expect(result.current.chosenSpecialType).toBe("login");
  expect(result.current.dirty).toBe(true);

  actions.savePage.mockResolvedValue(savedPage({ id: 9, specialType: "login" }));
  await act(async () => void (await result.current.save("published")));

  expect(actions.savePage.mock.calls[1][0]).toMatchObject({ id: 9, specialType: "login" });
  expect(result.current.dirty).toBe(false);
});

test("a saved type shows its label and its fixed URL", async () => {
  actions.savePage.mockResolvedValue(savedPage({ specialType: "login", specialLabel: "Login", fixedUrl: "/login" }));
  const { result } = renderHook(() => usePageDocument(builder(), undefined));

  act(() => result.current.setMeta({ title: "T", slug: "t", specialType: "login" }));
  await act(async () => void (await result.current.save()));

  expect(result.current.specialType).toBe("login");
  expect(result.current.fixedUrl).toBe("/login");
  expect(result.current.chosenSpecialType).toBe("login");
  expect(result.current.dirty).toBe(false);
});
