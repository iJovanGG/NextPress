"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import NextPressClientElement from "./NextPressClientElement";
import ElementErrorBoundary from "./ElementErrorBoundary";
import ElementFailedPlaceholder from "./ElementFailedPlaceholder";
import ElementMissingPlaceholder from "./ElementMissingPlaceholder";
import { loadPageDefaults, reportElementFailure } from "NextPress/page-builder/actions";
import { chooseDefaultContent, type DefaultContentRequest } from "NextPress/page-builder/pageDefaults";
import type { SpecialTypeChoice } from "./AdvancedSettingsTab";
import { trashConfirmation, unpublishConfirmation } from "NextPress/page-builder/pageConfirmations";
import EntranceObserver from "NextPress/page-builder/EntranceObserver";
import { backgroundVideoElement } from "NextPress/page-builder/BackgroundVideo";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { withHostSettings } from "NextPress/page-builder/element-settings/styleSettings";
import {
  builderCss,
  builderCustomCss,
  entranceRuleByClass,
  elementAttributes,
  elementClasses,
  HOVER_PREVIEW,
  type StyledNode,
} from "NextPress/page-builder/element-settings/pageCss";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { BuilderStylesheets } from "NextPress/page-builder/builder-stylesheets/canvasStylesheets";
import { VIEWPORTS, viewportIndex } from "../viewports";
import { CANVAS_SCOPE } from "NextPress/components/input-controls/canvasScope";
import { DEVICE_FRAMES, type DeviceFrameProps } from "./DeviceFrame";
import ChildrenWrapperBuilder from "../elements/components/ChildrenWrapper.builder";
import StructurePicker from "./StructurePicker";
import BuilderShell from "./BuilderShell";
import BuilderPanel from "./BuilderPanel";
import AddPlaceholder from "./AddPlaceholder";
import PageElementContextMenu, { type MenuPoint } from "./PageElementContextMenu";
import {
  canAddContainer,
  containerId,
  elementMenuItems,
  pasteMenuItems,
  type ElementMenuSource,
  type MenuItem,
} from "./pageElementMenu";
import { useCatalogShortcuts } from "../hooks/useCatalogShortcuts";
import { useModifierShortcut } from "../hooks/useModifierShortcut";
import BuilderSettings from "./BuilderSettings";
import BuilderPageSettings from "./BuilderPageSettings";
import BuilderLayoutSettings from "./BuilderLayoutSettings";
import { exportContent } from "../exportContent";
import BuilderToolbar from "./BuilderToolbar";
import { ChevronDownIcon } from "NextPress/cpanel-components/icons";
import DormantContentWarning from "./DormantContentWarning";
import { useBuilderManager, type BuilderManager } from "../hooks/useBuilderManager";
import { usePageDocument, type NewPageStart } from "../hooks/usePageDocument";
import { useElementSize } from "../hooks/useElementSize";
import { useBuilderExitGuard } from "../exitGuard";
import { hasPublishableTitle } from "NextPress/guards/pageTypeGuards";
import BuilderDragContext from "../canvas/BuilderDragContext";
import { treeNodes, type CanvasNode } from "NextPress/documents/tree";
import { REGION_ELEMENT_ID, extractRegions, findRegions } from "NextPress/documents/regions";
import type { SaveTemplateInput, TemplateActionResult } from "../templateActions";
import type { ResolvedPageOptions } from "NextPress/page-types/pageTypeRegistry";
import type { PageTaxonomyChoice } from "NextPress/page-builder/types/pageTaxonomies";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import {
  defaultArchiveTaxonomy,
  simulatedArchive,
  type ArchiveTaxonomyChoice,
} from "NextPress/page-builder/archiveSimulation";
import BuilderContextModal, { type ContextChoice } from "./BuilderContextModal";
import { simulatedPage } from "NextPress/page-builder/simulationPages";
import { ARCHIVE, type TemplateType } from "NextPress/registries/types/templates";
import BuilderFilterModal from "./BuilderFilterModal";
import type { CanvasFilterContext } from "NextPress/filters/filterContext";
import { archiveSimulation, pageSimulation, type CanvasSimulation } from "NextPress/page-builder/canvasSimulation";
import { filterOutcome, isOmitted } from "NextPress/filters/filterOutcome";
import { withoutOmittedLayout } from "../canvas/shownTree";
import PageTree from "./PageTree";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import { setModeBodyClass } from "NextPress/exports/setModeBodyClass";
import BuilderAssistant from "./BuilderAssistant";
import type { AssistantModels } from "../assistant/assistantChoice";

// The space around a device frame: px-10 and py-6 on the canvas area.
const FRAME_PADDING = { x: 80, y: 48 };

// The failure that the toolbar shows: the trash failure first, else the document's.
function failureOf(trashError: string | undefined, documentError: string | undefined) {
  const message = trashError ?? documentError;
  return message === undefined ? undefined : { title: "Something went wrong", message };
}

// An element dropped from the catalog is selected, so its settings open at once.
function addDropped(builder: BuilderManager, parentKey: string | null, index: number, elementId: string) {
  const key = builder.add(parentKey, index, elementId);
  if (key) builder.select(key);
  return key;
}

export default function BuilderCanvas({
  elements,
  blockedElementIds,
  pageId,
  template,
  templateStyles,
  templateEditor,
  newPage,
  options,
  taxonomies,
  slugPrefix,
  specialTypes,
  trashPages,
  stylesheets,
  assistant = false,
  assistantModels,
  canListUsers = false,
  canPublish = false,
}: {
  // All registered elements, for the nodes already on the page.
  elements: SerializedPageElement[];
  // The elements that the user's role cannot place or edit.
  blockedElementIds?: string[];
  pageId?: number;
  // A new page's layout. Its tree becomes the canvas, locked outside regions.
  template?: CanvasNode[];
  // The styles a new page starts with, from its page template.
  templateStyles?: StyleMap;
  // Set when the builder edits a template instead of a page. The route picks
  // the actions and the label for the kind of template.
  templateEditor?: {
    pageType: string;
    templateType: TemplateType;
    // What the Context modal shows as the page's template name.
    templateName: string;
    name: string;
    content: CanvasNode[];
    styleSettings: StyleMap;
    // Whether the layout around the regions is locked.
    lockLayout: boolean;
    saveLabel: string;
    save: (input: SaveTemplateInput) => Promise<TemplateActionResult>;
    // What the canvas goes back to on a reset.
    defaults: { content: CanvasNode[]; styleSettings: StyleMap };
    // The routable taxonomies the core archive editor can simulate. Absent for any other editor.
    archiveTaxonomies?: ArchiveTaxonomyChoice[];
  };
  // A new page's type and its author, resolved by the route.
  newPage?: NewPageStart;
  // The page type's declared option fields, resolved by the route: the
  // registry is server state and cannot be read from the browser.
  options?: ResolvedPageOptions;
  // The taxonomies that list the page's type, for the same reason.
  taxonomies?: PageTaxonomyChoice[];
  // The page type's URL prefix, shown in front of the slug box.
  slugPrefix?: string;
  // Every registered special type, given only to a user with manage_options.
  specialTypes?: SpecialTypeChoice[];
  // The pages list's own trash action, handed down by the route.
  trashPages: (ids: number[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  // The client stylesheets and the layout's of the public page, changed for the canvas.
  stylesheets: BuilderStylesheets;
  // Whether the AI is set up, which the route reads from the server env.
  assistant?: boolean;
  // The assistant's model lists and the author's choice.
  assistantModels?: AssistantModels;
  // Whether the builder user holds ListUsers, which the Context modal's user search needs.
  canListUsers?: boolean;
  // Whether the builder user may publish this page, which the route reads from the guards.
  canPublish?: boolean;
}) {
  const builder = useBuilderManager(elements, blockedElementIds);
  const { elementById } = builder;
  const styledNodes = useMemo(
    (): StyledNode[] =>
      treeNodes(builder.tree).map((node) => {
        const definition = elementById(node.elementId);
        return { ...node, fields: withHostSettings(definition?.settings, definition?.styleSettings) };
      }),
    [builder.tree, elementById]
  );
  const customCss = useMemo(
    () => builderCustomCss(builder.styles, styledNodes),
    [builder.styles, styledNodes]
  );
  // An animation restarts only when its name changes, so the canvas replays the
  // one of an element whose entrance rule changed. A layout effect, so the
  // EntranceObserver search comes after it.
  const entranceRules = useMemo(
    () => entranceRuleByClass(builder.styles, styledNodes),
    [builder.styles, styledNodes]
  );
  const shownEntranceRules = useRef(entranceRules);
  useLayoutEffect(() => {
    for (const [nodeClass, css] of entranceRules) {
      if (shownEntranceRules.current.get(nodeClass) === css) continue;
      const element = document.querySelector<HTMLElement>(`.${nodeClass}`);
      if (!element) continue;
      // A finished animation is gone, so only a removed and restored animation plays again.
      element.style.animation = "none";
      void element.offsetWidth;
      element.style.animation = "";
    }
    shownEntranceRules.current = entranceRules;
  }, [entranceRules]);
  const activeIndex = Math.max(0, viewportIndex(builder.activeViewport));
  const canvasWidth = VIEWPORTS[activeIndex].maxWidth;
  const canvasArea = useRef<HTMLDivElement>(null);
  const area = useElementSize(canvasArea);
  // A device frame shows only when the free area holds the whole device at
  // the viewport width. Otherwise the canvas shows without it.
  const device = DEVICE_FRAMES[VIEWPORTS[activeIndex].icon];
  const needed = device && canvasWidth !== undefined ? device.size(canvasWidth) : undefined;
  const Frame =
    needed &&
    area &&
    area.width >= needed.width + FRAME_PADDING.x &&
    area.height >= needed.height + FRAME_PADDING.y
      ? device?.Frame
      : undefined;
  const pageDoc = usePageDocument(
    builder,
    pageId,
    newPage,
    templateEditor && {
      pageType: templateEditor.pageType,
      templateName: templateEditor.templateName,
      save: templateEditor.save,
    }
  );
  const templated = template !== undefined || templateEditor?.lockLayout === true || pageDoc.hasLayout;
  const [pageSettingsOpen, setPageSettingsOpen] = useState(false);
  const [focusTitle, setFocusTitle] = useState(false);
  const [settingsOnAdvanced, setSettingsOnAdvanced] = useState(false);
  // Held until the page reloads, so Undo does not bring the warning back.
  const [dormantDismissed, setDormantDismissed] = useState(false);
  const openSettings = ({ focusTitle: onTitle, advanced }: { focusTitle: boolean; advanced: boolean }) => {
    setFocusTitle(onTitle);
    setSettingsOnAdvanced(advanced);
    setPageSettingsOpen(true);
  };
  const [contextOpen, setContextOpen] = useState(false);
  const [filterKey, setFilterKey] = useState<string>();
  const [treeOpen, setTreeOpen] = useState(false);
  // While an element is held, the canvas has np-canvas--dragging and the regions turn green.
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<{ at: MenuPoint; items: MenuItem[] }>();
  const openMenu = (at: MenuPoint, items: MenuItem[]) => setMenu({ at, items });
  const closeMenu = useCallback(() => setMenu(undefined), []);
  const menuSource: ElementMenuSource = {
    canDuplicate: builder.canDuplicate,
    isMissing: builder.isMissing,
    placementError: builder.placementError,
    pasteCheck: builder.pasteCheck,
    canPasteStyle: builder.canPasteStyle,
    onCopy: builder.copy,
    onPaste: builder.paste,
    onCopyStyle: builder.copyStyle,
    onPasteStyle: builder.pasteStyle,
    // A container in a container is like a column, so it skips the structure picker.
    onAddContainer: (key) =>
      builder.add(key, builder.nodeByKey(key)?.children.length ?? 0, containerId, { openPicker: false }),
    onDuplicate: builder.duplicate,
    onFilter: setFilterKey,
    onRemove: builder.remove,
  };
  const outlined = useRef<HTMLElement | null>(null);
  // The canvas has its own color scheme, apart from the cpanel theme.
  const { darkMode: canvasDark } = builder;
  const [elementsOpen, setElementsOpen] = useState(true);
  const elementSearchRef = useRef<HTMLInputElement>(null);
  // The settings panel covers the catalog, so a selected element hides it.
  const showCatalogSearch = useCatalogShortcuts({
    open: elementsOpen && !builder.selectedKey,
    setOpen: setElementsOpen,
    searchRef: elementSearchRef,
    onReveal: () => {
      if (builder.selectedKey) builder.toggleSelected(builder.selectedKey);
    },
  });
  const rootPlaceholder = (
    <AddPlaceholder
      empty={builder.tree.length === 0}
      onAddElement={showCatalogSearch}
      onAddContainer={canAddContainer(builder, null) ? () => builder.add(null, builder.tree.length, containerId) : undefined}
      onOpenMenu={(at) => {
        const items = pasteMenuItems(null, menuSource);
        if (items.length === 0) return false;
        openMenu(at, items);
      }}
    />
  );
  const [trashError, setTrashError] = useState<string>();
  const router = useRouter();
  const { setDirty, confirm } = useBuilderExitGuard();
  useEffect(() => {
    globalThis.__NEXTPRESS_BUILDER__ = true;
    return () => {
      globalThis.__NEXTPRESS_BUILDER__ = undefined;
    };
  }, []);
  // Starts anonymous, which is what an unauthenticated visitor sees: no user is
  // the absence of a user, not an unset value.
  const [contextChoice, setContextChoice] = useState<ContextChoice>({});

  // What the request would look like if this page were served now. The builder
  // has no request of its own, so this is sent with each loader call and opened
  // as the context there. The page is derived and the user is chosen.
  // The type in the page settings select, before Save too. "" is no type.
  const simulatedSpecialType = pageDoc.chosenSpecialType === "" ? undefined : pageDoc.chosenSpecialType;
  const simulatedPageContext: SimulatedPageContext = useMemo(
    () => ({
      // The edited template still decides which layout renders, so it keeps the template name.
      page: contextChoice.page
        ? simulatedPage({ ...contextChoice.page, templateName: pageDoc.templateName })
        : simulatedPage({
            id: pageDoc.id,
            title: pageDoc.title,
            slug: pageDoc.slug,
            authorId: pageDoc.authorId,
            pageType: pageDoc.pageType,
            status: pageDoc.pageStatus,
            createdAt: pageDoc.createdAt,
            meta: pageDoc.meta,
            templateName: pageDoc.templateName,
            specialType: simulatedSpecialType,
          }),
      user: contextChoice.user,
    }),
    [
      pageDoc.id,
      pageDoc.title,
      pageDoc.slug,
      pageDoc.authorId,
      pageDoc.pageType,
      pageDoc.pageStatus,
      pageDoc.createdAt,
      pageDoc.templateName,
      simulatedSpecialType,
      pageDoc.meta,
      contextChoice,
    ]
  );

  // An archive layout has no page, so its editor simulates an archive instead.
  const archiveTemplateEditor = templateEditor?.templateType === ARCHIVE ? templateEditor : undefined;
  const archiveEditor = archiveTemplateEditor !== undefined;
  const archiveChoice = useMemo(() => {
    if (!archiveTemplateEditor) return undefined;
    if (contextChoice.archive) return contextChoice.archive;

    const { pageType, archiveTaxonomies = [] } = archiveTemplateEditor;
    const taxonomyName = defaultArchiveTaxonomy(pageType, archiveTaxonomies);
    return taxonomyName === undefined ? undefined : { taxonomyName };
  }, [contextChoice.archive, archiveTemplateEditor]);
  const simulatedArchiveContext = useMemo(
    () => simulatedArchive(archiveChoice, contextChoice.user),
    [archiveChoice, contextChoice.user]
  );
  const pageCanvas = useMemo(() => pageSimulation(simulatedPageContext), [simulatedPageContext]);
  const archiveCanvas = useMemo(() => archiveSimulation(simulatedArchiveContext), [simulatedArchiveContext]);
  const simulation = archiveEditor ? archiveCanvas : pageCanvas;

  const canvasStylesheets = useCanvasStylesheets(stylesheets, simulation, simulatedSpecialType);
  const filterContext = simulation.filterContext;
  const shownTree = useMemo(
    () => (templated ? withoutOmittedLayout(builder.tree, filterContext) : builder.tree),
    [templated, builder.tree, filterContext]
  );
  // A context change can hide the selected element, which then has no canvas box to select.
  const { selectedKey, toggleSelected } = builder;
  useEffect(() => {
    if (!selectedKey) return;
    const shown = treeNodes(shownTree).some((node) => node.key === selectedKey);
    if (!shown) toggleSelected(selectedKey);
  }, [shownTree, selectedKey, toggleSelected]);

  const { replaceTree } = builder;
  const { markClean } = pageDoc;

  // Seeds the canvas once with the template being edited or the new page's
  // layout and page template, which are not unsaved changes.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    if (templateEditor) {
      seeded.current = true;
      replaceTree(templateEditor.content, templateEditor.styleSettings);
      markClean();
    } else if (template) {
      seeded.current = true;
      replaceTree(template, templateStyles);
      markClean();
    }
  }, [template, templateStyles, templateEditor, replaceTree, markClean]);

  // Only the canvas changes. Saving it as the default removes the stored record.
  const resetToDefault = async () => {
    if (!templateEditor) return;
    const yes = await confirm({
      title: "Reset to default?",
      message: "The canvas goes back to the default content and styles. Nothing is stored until you save.",
      confirmLabel: "Reset",
    });
    if (!yes) return;

    builder.replaceDocument(templateEditor.defaults.content, templateEditor.defaults.styleSettings);
  };

  const applyDefaultContent = async (request: DefaultContentRequest) => {
    const defaults = await loadPageDefaults(pageDoc.pageType, request.specialType);
    const current = { tree: builder.tree, styleSettings: builder.styles };
    const chosen = chooseDefaultContent(request, current, defaults);
    if (chosen) builder.replaceDocument(chosen.tree, chosen.styleSettings);
  };

  // The menu lives in the layout, so it learns about unsaved changes here.
  useEffect(() => setDirty(pageDoc.dirty), [pageDoc.dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);

  const trash = async () => {
    const id = pageDoc.id;
    const yes = await confirm(trashConfirmation(pageDoc));
    if (!yes) return;

    if (id !== undefined) {
      const result = await trashPages([id]).catch(() => ({
        ok: false as const,
        error: "Could not move the page to the trash.",
      }));
      if (!result.ok) {
        setTrashError(result.error);
        return;
      }
    }
    router.push(`/cpanel/pages/${pageDoc.pageType}`);
  };

  // A type that must keep its page cannot be unpublished at all, so it never gets here.
  const save = async () => {
    setTrashError(undefined);
    if (pageDoc.pageStatus === "published" && !hasPublishableTitle(pageDoc.title)) {
      openSettings({ focusTitle: true, advanced: false });
      return;
    }
    const confirmation = unpublishConfirmation(pageDoc);
    if (confirmation) {
      const yes = await confirm(confirmation);
      if (!yes) return;
    }
    await pageDoc.save();
  };

  const failure = failureOf(trashError, pageDoc.status === "error" ? pageDoc.error : undefined);

  const canvasElementOf = (key: string) => {
    const own = nodeClass(key);
    return own ? document.querySelector<HTMLElement>(`.${own}`) : null;
  };
  const selectFromTree = (key: string) => {
    builder.select(key);
    canvasElementOf(key)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  // The outline is set on the element itself, so the elements stay free of tree code.
  const outlineFromTree = (key: string | null) => {
    if (outlined.current) outlined.current.style.outline = "";
    outlined.current = key ? canvasElementOf(key) : null;
    if (outlined.current) outlined.current.style.outline = "2px solid var(--color-brand-500)";
  };
  const toggleTree = () => {
    outlineFromTree(null);
    setTreeOpen((open) => !open);
  };
  useModifierShortcut("g", toggleTree);
  const toggleDark = () => setModeBodyClass(canvasDark ? "light" : "dark");
  useModifierShortcut("d", toggleDark);
  // A layout exports its whole tree; a page or page template only its regions.
  const editsLayout = templateEditor !== undefined && !templateEditor.lockLayout;
  const exportCurrentContent = () =>
    exportContent(editsLayout ? builder.tree : extractRegions(builder.tree), builder.styles);

  // Put the new id in the URL, or a reload would still look like "new page" and
  // save a second record. replaceState, not a push: the page gained an address.
  useEffect(() => {
    if (pageDoc.id === undefined || pageId !== undefined) return;

    const url = new URL(window.location.href);
    if (url.searchParams.get("page") === String(pageDoc.id)) return;

    url.searchParams.set("page", String(pageDoc.id));
    // The page exists now, so it is no longer being created. Left in place,
    // ?type= would send a reload back down the create path.
    url.searchParams.delete("type");
    window.history.replaceState(null, "", url);
  }, [pageDoc.id, pageId]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <BuilderToolbar
        templateEditor={
          templateEditor && {
            name: templateEditor.name,
            saveLabel: templateEditor.saveLabel,
          }
        }
        title={pageDoc.title}
        // The stored URL, so a pending rename does not link to nothing; only a
        // published page has a public page behind it.
        url={
          pageDoc.savedStatus === "published" && pageDoc.savedSlug
            ? (pageDoc.fixedUrl ??
              `${
                pageDoc.savedUrlParentPath
                  ? `/${pageDoc.savedUrlParentPath}/`
                  : `/${slugPrefix ? `${slugPrefix}/` : ""}`
              }${pageDoc.savedSlug}`)
            : undefined
        }
        savedStatus={pageDoc.savedStatus}
        chosenStatus={pageDoc.pageStatus}
        specialLabel={pageDoc.keepsSpecialType ? pageDoc.specialLabel : undefined}
        canPublish={canPublish}
        dirty={pageDoc.dirty}
        status={trashError ? "error" : pageDoc.status}
        failure={failure}
        onDismissFailure={() => {
          setTrashError(undefined);
          pageDoc.dismissError();
        }}
        viewport={builder.activeViewport}
        onChooseViewport={builder.setActiveViewport}
        dark={canvasDark}
        onToggleDark={toggleDark}
        canUndo={builder.canUndo}
        canRedo={builder.canRedo}
        onUndo={builder.undo}
        onRedo={builder.redo}
        treeOpen={treeOpen}
        onToggleTree={toggleTree}
        onOpenContext={() => setContextOpen(true)}
        onOpenSettings={() => openSettings({ focusTitle: false, advanced: false })}
        onEditTitle={() => openSettings({ focusTitle: true, advanced: false })}
        onChoose={(next) => {
          setTrashError(undefined);
          pageDoc.chooseStatus(next);
        }}
        onSave={() => void save()}
        onTrash={() => void trash()}
      />

      {!templateEditor && !dormantDismissed && (
        <DormantContentWarning
          regions={pageDoc.dormantRegions}
          hasRegion={pageDoc.hasRegion}
          hasLayout={pageDoc.hasLayout}
          layoutLabel={pageDoc.layoutLabel}
          hasContent={pageDoc.hasStoredContent}
          onMove={() => openSettings({ focusTitle: false, advanced: true })}
          onDismiss={() => setDormantDismissed(true)}
        />
      )}

      {contextOpen && (
        <BuilderContextModal
          choice={contextChoice}
          canListUsers={canListUsers}
          templateEditor={
            templateEditor && {
              pageType: templateEditor.pageType,
              templateType: templateEditor.templateType,
              archiveTaxonomies: templateEditor.archiveTaxonomies,
            }
          }
          onApply={setContextChoice}
          onClose={() => setContextOpen(false)}
        />
      )}

      {filterKey !== undefined && builder.nodeByKey(filterKey) && (
        <BuilderFilterModal
          key={filterKey}
          filter={builder.nodeByKey(filterKey)?.filter}
          context={filterContext}
          onApply={(filter) => builder.setFilter(filterKey, filter)}
          onClose={() => setFilterKey(undefined)}
        />
      )}

      <BuilderDragContext elementById={elementById} onDraggingChange={setDragging}>
      <div className="flex min-h-0 flex-1">
      {/* The settings panel lives in this column, so a selection opens it
          even while the elements are collapsed. */}
      <div
        className={`relative flex shrink-0 flex-col overflow-hidden border-r border-gray-200 bg-white transition-[width] duration-300 dark:border-gray-800 dark:bg-gray-900 ${
          elementsOpen || builder.selectedKey ? "w-64" : "w-12"
        }`}
      >
        {elementsOpen ? (
          <div className="min-h-0 w-64 flex-1 overflow-y-auto">
            <BuilderPanel
              elements={builder.placeableElements}
              onCollapse={() => setElementsOpen(false)}
              searchRef={elementSearchRef}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setElementsOpen(true)}
            aria-label="Show elements"
            title="Show elements"
            className="mx-auto mt-3 flex size-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <ChevronDownIcon className="size-5 -rotate-90" />
          </button>
        )}

        {builder.selectedKey && (
          <BuilderSettings
            builder={builder}
            onClose={() => builder.toggleSelected(builder.selectedKey!)}
          />
        )}
      </div>

      {pageSettingsOpen && templateEditor && (
        <BuilderLayoutSettings
          missingCount={builder.missingCount(templated)}
          onPurge={() => builder.purgeMissing(templated)}
          onReset={() => void resetToDefault()}
          exportContent={exportCurrentContent}
          busy={pageDoc.status === "loading" || pageDoc.status === "saving"}
          onClose={() => setPageSettingsOpen(false)}
        />
      )}

      {pageSettingsOpen && !templateEditor && (
        <BuilderPageSettings
          document={pageDoc}
          focusTitle={focusTitle}
          onClose={() => setPageSettingsOpen(false)}
          options={options}
          taxonomies={taxonomies}
          slugPrefix={slugPrefix}
          missingCount={builder.missingCount(templated)}
          onPurge={() => builder.purgeMissing(templated)}
          dormantRegions={pageDoc.dormantRegions}
          liveRegions={findRegions(builder.tree).map((region) => region.name)}
          onMoveDormant={builder.moveDormant}
          openOnAdvanced={settingsOnAdvanced}
          specialTypes={specialTypes}
          onDefaultContent={(request) => void applyDefaultContent(request)}
          exportContent={exportCurrentContent}
        />
      )}

      <div
        ref={canvasArea}
        // Darker than the canvas, so the edges of a narrower viewport show.
        className={`flex min-h-0 min-w-0 flex-1 flex-col bg-gray-200 dark:bg-black ${
          Frame ? "items-center overflow-hidden px-10 py-6" : ""
        }`}
      >
        {/* In the order of the public page: the stylesheets with the layout's last, then the page's own CSS.
            No precedence, so React keeps each link here and can remove it. */}
        {canvasStylesheets.map((stylesheet) => (
          <link key={stylesheet.name} rel="stylesheet" href={stylesheet.url} data-name={stylesheet.name} />
        ))}
        {/* All 4 tags, widest first: the container queries pick the rules. */}
        {VIEWPORTS.map((viewport, index) => (
          <ViewportStyle key={viewport.id} styles={builder.styles} nodes={styledNodes} index={index} />
        ))}
        {/* After the stylesheets, as on the public page. */}
        <style data-theme-variables="">{stylesheets.variablesCss}</style>
        <style data-custom-css="">{customCss}</style>
        <EntranceObserver refresh={entranceRules} />
        <Framed frame={Frame} width={canvasWidth}>
          {/* The query container, which a narrow window makes narrower. It has
              no scrollbar, so its width is the viewport width, as on a device. */}
          {/* The container also measures its height, so cqh reads the device screen. */}
          <div
            style={{ width: canvasWidth, containerType: "size" }}
            // Auto margins stop the stretch, so Desktop must not have them.
            className={`@container flex min-h-0 max-w-full flex-1 flex-col ${
              canvasWidth === undefined ? "" : "mx-auto"
            }`}
          >
          {/* contain-layout: a fixed element uses the canvas as its box, so it
              cannot cover the toolbar or the panels. */}
          <div className={`${canvasDark ? "dark" : "light"} ${CANVAS_SCOPE} ${dragging ? "np-canvas--dragging" : ""} min-h-0 flex-1 overflow-y-auto contain-layout`}>
          {/* The page CSS is scoped to the box above, which a scope never matches
              itself, so the body rules (background, text) go on this box. */}
          <div className="np-main-content flex min-h-full flex-col">
          {/* flex-1 lets a drop below the last element land. */}
            <ChildrenWrapperBuilder
              locked={templated}
              classes="relative flex flex-1 flex-col"
              onDropElement={(elementId, index, movingKey) =>
                movingKey ? builder.move(movingKey, null, index) : addDropped(builder, null, index, elementId)
              }
              // A template editor adds through its regions, and an empty one through the button below.
              end={
                templated || templateEditor || pageDoc.status === "loading" ? undefined : rootPlaceholder
              }
            >
              {builder.tree.length === 0 ? (
                pageDoc.status === "loading" ? (
                  <div data-builder-ui="" data-wrapper-placeholder="" className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">
                    Loading…
                  </div>
                ) : templateEditor && !templated ? (
                  rootPlaceholder
                ) : null
              ) : (
                shownTree.map((node) => (
                  <CanvasElement
                    key={node.key}
                    node={node}
                    builder={builder}
                    locked={templated}
                    simulation={simulation}
                    filterContext={filterContext}
                    menuSource={menuSource}
                    onAddElement={showCatalogSearch}
                    onOpenMenu={openMenu}
                  />
                ))
              )}
            </ChildrenWrapperBuilder>
          </div>
          </div>
          </div>
        </Framed>
      </div>
      </div>
      <PageTree
        open={treeOpen}
        onClose={() => {
          outlineFromTree(null);
          setTreeOpen(false);
        }}
        anchor={canvasArea}
        tree={shownTree}
        locked={templated}
        styles={builder.styles}
        resolvedStylesFor={builder.resolvedStylesFor}
        viewport={builder.activeViewport}
        selectedKey={builder.selectedKey}
        filterContext={filterContext}
        elementById={elementById}
        {...menuSource}
        onSelect={selectFromTree}
        onHover={outlineFromTree}
        onMove={builder.move}
      />
      </BuilderDragContext>

      {menu && <PageElementContextMenu at={menu.at} items={menu.items} onClose={closeMenu} />}

      {assistant && (
        <BuilderAssistant
          builder={builder}
          page={{ id: pageDoc.id, pageType: pageDoc.pageType }}
          models={assistantModels}
          simulatedContext={JSON.stringify({ user: contextChoice.user ?? null, pageId: contextChoice.page?.id ?? null })}
        />
      )}
    </div>
  );
}

// The same generator the save runs, so the canvas shows what will publish.
// Template nodes have no entries in the style map, so they get no rules.
const ViewportStyle = memo(
  function ViewportStyle({ styles, nodes, index }: { styles: StyleMap; nodes: StyledNode[]; index: number }) {
    return <style data-viewport={VIEWPORTS[index].id}>{builderCss(styles, nodes, index)}</style>;
  },
  // A viewport reads only its own values and those of each wider one.
  (before, after) =>
    before.index === after.index &&
    before.nodes === after.nodes &&
    before.styles.nodes === after.styles.nodes &&
    VIEWPORTS.slice(0, after.index + 1).every(
      (viewport) => before.styles.viewports?.[viewport.id] === after.styles.viewports?.[viewport.id]
    )
);

function Framed({
  frame: Frame,
  width,
  children,
}: {
  frame: ComponentType<DeviceFrameProps> | undefined;
  width: number | undefined;
  children: ReactNode;
}) {
  return Frame && width !== undefined ? <Frame width={width}>{children}</Frame> : children;
}

// The conditional stylesheets follow the simulated user and the simulated special type.
// Until one changes, the names that are on are the ones the route found for a
// signed-out visitor.
function useCanvasStylesheets(
  { stylesheets, on }: BuilderStylesheets,
  simulation: CanvasSimulation,
  specialType: string | undefined
) {
  const [onNames, setOnNames] = useState(on);
  const latest = useRef(simulation);
  const requestRef = useRef(0);
  const contextKey = JSON.stringify([simulation.user ?? null, specialType ?? null]);
  const firstContextKey = useRef(contextKey);

  useEffect(() => {
    latest.current = simulation;
  }, [simulation]);

  useEffect(() => {
    if (requestRef.current === 0 && contextKey === firstContextKey.current) return;
    // A late response must not overwrite the newer one.
    const request = ++requestRef.current;
    latest.current
      .stylesheetsOn()
      .then((names) => {
        if (requestRef.current === request) setOnNames(names);
      })
      .catch((error) => console.error("[nextpress] the conditional canvas stylesheets did not update", error));
  }, [contextKey]);

  return useMemo(() => {
    const onSet = new Set(onNames);
    return stylesheets.filter((sheet) => !sheet.conditional || onSet.has(sheet.name));
  }, [stylesheets, onNames]);
}

// An element declaring loadData gets its data here rather than on the server:
// the builder is one client render, so an element dropped in and one restored
// from a saved page take the same path. The display route resolves it during
// SSR instead -- see PageRenderer.resolveData.
function useInitialData(
  elementId: string,
  wanted: boolean,
  settings: Record<string, unknown>,
  simulation: CanvasSimulation
): { initialData: unknown; loadFailure: LoadFailure | undefined } {
  const [initialData, setInitialData] = useState<unknown>(undefined);
  const [loadFailure, setLoadFailure] = useState<LoadFailure | undefined>(undefined);
  const requestRef = useRef(0);
  // Settings feed the loader, so a changed setting refetches -- serialised
  // because the object identity changes on every render.
  const settingsKey = JSON.stringify(settings);

  // Covers the page and the simulated user together, so changing either
  // refetches exactly the mounted elements that asked for data.
  const contextKey = simulation.key;
  const latest = useRef(simulation);
  useEffect(() => {
    latest.current = simulation;
  }, [simulation]);

  useEffect(() => {
    if (!wanted) return;

    // Editing a setting mid-flight would otherwise let a stale response
    // overwrite the newer one.
    const request = ++requestRef.current;

    latest.current
      .elementData(elementId, JSON.parse(settingsKey))
      .then((result) => {
        if (requestRef.current !== request) return;
        setInitialData(result.failed ? undefined : result.data);
        setLoadFailure(result.failed ? { message: result.message } : undefined);
      })
      .catch((error: unknown) => {
        if (requestRef.current !== request) return;
        setInitialData(undefined);
        setLoadFailure({ message: error instanceof Error ? error.message : String(error) });
      });
  }, [elementId, wanted, settingsKey, contextKey]);

  return { initialData, loadFailure };
}

// A loader that threw. The message is absent in production.
interface LoadFailure {
  message: string | undefined;
}

// `locked` nodes are template scaffolding: inherited by children and released
// at a pageContent boundary.
function CanvasElement({
  node,
  builder,
  locked = false,
  simulation,
  filterContext,
  menuSource,
  onAddElement,
  onOpenMenu,
  ancestorOmitted = false,
}: {
  node: CanvasNode;
  builder: BuilderManager;
  locked?: boolean;
  simulation: CanvasSimulation;
  filterContext: CanvasFilterContext;
  menuSource: ElementMenuSource;
  onAddElement: () => void;
  onOpenMenu: (at: MenuPoint, items: MenuItem[]) => void;
  // An omitted container has one overlay, so its descendants get none.
  ancestorOmitted?: boolean;
}) {
  const definition = builder.elementById(node.elementId);
  const Component = builder.componentFor(node.elementId);
  const settings = builder.resolvedSettingsFor(node.key);
  // The selected element shows its hover rules while hover mode edits them.
  const hoverPreview = builder.hoverMode && builder.isSelected(node.key);
  const className = hoverPreview ? `${elementClasses(node)} ${HOVER_PREVIEW}` : elementClasses(node);
  const attributes = elementAttributes(node);
  const backgroundVideo = backgroundVideoElement(node);
  const settingsKey = JSON.stringify(settings);
  const { initialData, loadFailure } = useInitialData(
    node.elementId,
    definition?.hasInitialData ?? false,
    settings,
    simulation
  );
  const filterResult = node.filter ? filterOutcome(node.filter, filterContext) : undefined;
  const filterError = filterResult && "error" in filterResult ? filterResult.error : undefined;
  const selfOmitted = isOmitted(filterResult);
  const isStructural = definition?.elementType === "structural";
  // Every element gets it, so a moving one such as the carousel can pause while it is edited.
  const selected = !locked && builder.isSelected(node.key);

  const isRegion = node.elementId === REGION_ELEMENT_ID;
  const childrenLocked = locked && !isRegion;
  const childRule = builder.childRule(node.key);

  // A structural element is its own shell: it takes these and renders the chrome
  // on its own root box, so nothing sits between it and its parent's layout.
  // Withholding them is what locks a node -- useShellBehavior then renders a
  // plain box.
  const addContainerHere = canAddContainer(builder, node.key);
  const onAddContainer = node.elementId === containerId && addContainerHere
    ? () => menuSource.onAddContainer(node.key)
    : undefined;
  const onDuplicate = builder.canDuplicate(node.key) ? () => builder.duplicate(node.key) : undefined;
  const onFilter = () => menuSource.onFilter(node.key);
  const onRemove = () => builder.remove(node.key);
  const openMenu = (at: MenuPoint) => {
    builder.select(node.key);
    onOpenMenu(at, elementMenuItems(node, menuSource));
  };
  const openPasteMenu = (at: MenuPoint) => {
    const items = pasteMenuItems(node.key, menuSource);
    if (items.length === 0) return false;
    onOpenMenu(at, items);
  };

  const shellProps = locked
    ? {
      elementId: node.elementId,
      label: builder.labelFor(node.elementId),
      className,
      attributes,
      backgroundVideo,
      onOpenMenu: isRegion ? openPasteMenu : undefined,
    }
    : {
      elementId: node.elementId,
      label: builder.labelFor(node.elementId),
      className,
      attributes,
      backgroundVideo,
      selected: builder.isSelected(node.key),
      onSelect: () => builder.select(node.key),
      onOpenMenu: openMenu,
      move: { elementId: node.elementId, key: node.key },
      onAddContainer,
      onDuplicate,
      onFilter,
      filter: node.filter,
      filterError,
      omitted: selfOmitted && !ancestorOmitted,
      onRemove,
    };

  // A structural element is its own shell, so its failure view brings the shell back.
  const failedView = (message: string | undefined) => {
    const placeholder = <ElementFailedPlaceholder elementId={node.elementId} message={message} />;
    return isStructural ? <BuilderShell {...shellProps}>{placeholder}</BuilderShell> : placeholder;
  };
  const reportFailure = (error: Error) => {
    reportElementFailure(node.elementId, node.key, error.message, error.stack ?? "").catch((reportError) =>
      console.warn("[nextpress] the element failure was not reported", reportError)
    );
  };

  const renderElement = (definition: SerializedPageElement): ReactNode => {
    if (!Component) {
      return (
        <NextPressClientElement
          src={definition.src ?? ""}
          props={{ ...node.props, settings, initialData, documentContext: "builder", selected }}
        />
      );
    }

    if (!definition.hasChildren) {
      return (
        <Component
          {...node.props}
          settings={settings}
          nodeKey={node.key}
          initialData={initialData}
          documentContext="builder"
          selected={selected}
          {...(isStructural ? shellProps : {})}
        />
      );
    }

    return (
      <Component
        {...node.props}
        settings={settings}
        initialData={initialData}
        documentContext="builder"
        selected={selected}
        {...(isStructural ? shellProps : {})}
      >
        <ChildrenWrapperBuilder
          accepts={childRule.accepts}
          excludes={childRule.excludes}
          full={!builder.hasRoom(node.key)}
          locked={childrenLocked}
          classes={definition.childWrapperClasses}
          onDropElement={(elementId, index, movingKey) =>
            movingKey
              ? builder.move(movingKey, node.key, index)
              : addDropped(builder, node.key, index, elementId)
          }
          end={
            isRegion && builder.placedKey !== node.key ? (
              <AddPlaceholder
                onAddElement={onAddElement}
                onAddContainer={addContainerHere ? () => builder.add(node.key, node.children.length, containerId) : undefined}
                onOpenMenu={openPasteMenu}
                empty={node.children.length === 0}
              />
            ) : undefined
          }
        >
          {builder.placedKey === node.key && node.children.length === 0 ? (
            <StructurePicker
              onType={(type) => builder.setSetting(node.key, "layout", type)}
              onPick={(structure) => builder.applyStructure(node.key, structure)}
              onClose={builder.closePicker}
            />
          ) : node.children.length === 0
            ? null
            : node.children.map((child) => (
              <CanvasElement
                key={child.key}
                node={child}
                builder={builder}
                locked={childrenLocked}
                simulation={simulation}
                filterContext={filterContext}
                menuSource={menuSource}
                onAddElement={onAddElement}
                onOpenMenu={onOpenMenu}
                ancestorOmitted={ancestorOmitted || selfOmitted}
              />
            ))}
        </ChildrenWrapperBuilder>
      </Component>
    );
  };

  const elementView = (): ReactNode => {
    if (!definition) return <ElementMissingPlaceholder elementId={node.elementId} />;
    if (loadFailure) return failedView(loadFailure.message);

    return (
      <ElementErrorBoundary fallback={(error) => failedView(error.message)} resetKey={settingsKey} onError={reportFailure}>
        {renderElement(definition)}
      </ElementErrorBoundary>
    );
  };
  const element = elementView();

  if (isStructural) return element;

  return (
    <BuilderShell {...shellProps}>
      {element}
    </BuilderShell>
  );
}
