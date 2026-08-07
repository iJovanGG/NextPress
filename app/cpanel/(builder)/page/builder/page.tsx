import type { ComponentProps } from "react";
import { notFound } from "next/navigation";
import PageBuilder from "NextPress/page-builder/PageBuilder";
import { pageElements } from "NextPress/page-builder/pageElements";
import { serializeElement } from "NextPress/page-builder/registry/serializeElement";
import BuilderCanvas from "NextPress/page-builder/components/BuilderCanvas";
import { findPageById, type PageEntry } from "NextPress/db/queries/pages";
import { composePage } from "NextPress/templates/composePage";
import { layoutLabel } from "NextPress/templates/layoutLabel";
import {
  layoutDefault,
  layoutStylesheet,
  loadLayout,
  loadPageTemplate,
  pageTemplateDefault,
} from "NextPress/templates/loadTemplates";
import { archiveDefault, loadArchiveLayout } from "NextPress/templates/loadArchiveLayout";
import { findArchiveTemplate, findTemplate, type TemplateSummary } from "NextPress/templates/templateList";
import {
  canCurrentUserManageOptions,
  canCurrentUserManageTemplates,
  canCurrentUserUseBuilderAssistant,
} from "NextPress/guards/sectionGuards";
import { ARCHIVE, CORE_ARCHIVE, LAYOUT, PAGE, type TemplateType } from "NextPress/registries/types/templates";
import type { ArchiveTaxonomyChoice } from "NextPress/page-builder/archiveSimulation";
import { saveArchiveLayout, saveLayout, savePageTemplate } from "NextPress/page-builder/templateActions";
import { newPageStart } from "NextPress/templates/newPageStart";
import type { SpecialTypeChoice } from "NextPress/page-builder/components/AdvancedSettingsTab";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { registeredSpecialType } from "NextPress/special-pages/specialPageProtection";
import {
  canCurrentUserCreatePageOfType,
  canCurrentUserEditPage,
} from "NextPress/guards/pageGuards";
import { canCurrentUserListUsers } from "NextPress/guards/userGuards";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { trashPages } from "../../../(panel)/pages/deleteActions";
import { getCurrentUserRole } from "NextPress/authorization/roles";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { pageOptionsFor } from "NextPress/page-types/pageOptionValues";
import {
  canvasStylesheets,
  type LayoutStylesheet,
} from "NextPress/page-builder/builder-stylesheets/canvasStylesheets";
import { assistantConfig } from "NextPress/page-builder/assistant/config";
import { chosenModels } from "NextPress/page-builder/assistant/chosenModels";
import type { PageRequestContext } from "NextPress/request-store/requestStore";

type CanvasProps = ComponentProps<typeof BuilderCanvas> & { key: string };

export default async function BuilderPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; type?: string; template?: string; templateType?: string }>;
}) {
  const { page, type, template, templateType } = await searchParams;

  const { key, ...props } = await canvasProps({ page, type, template, templateType });

  return (
    <div className="flex min-h-0 flex-1">
      {new PageBuilder().scripts()}
      <BuilderCanvas key={key} {...props} />
    </div>
  );
}

// A new page or a template wins over a page id: the builder rewrites the URL
// with ?page= after the first save, so a stale id would edit the old page.
async function canvasProps(query: {
  page?: string;
  type?: string;
  template?: string;
  templateType?: string;
}): Promise<CanvasProps> {
  if (query.template !== undefined) {
    if (query.templateType === LAYOUT) return openLayout(query.template);
    if (query.templateType === PAGE) return openPageTemplate(query.template);
    if (query.templateType === ARCHIVE) return openArchiveLayout(query.template);
    notFound();
  }

  const pageId = Number(query.page);
  const validId =
    query.type === undefined && Number.isInteger(pageId) && pageId > 0 ? pageId : undefined;
  const stored = validId ? await findPageById(validId) : undefined;

  if (stored) return openPage(stored);
  return newPage(query.type ?? CORE_PAGE_TYPE);
}

// Gated like the templates screens. Notfound, not a 403, so the screen is not
// confirmed to exist.
async function templateLabel(find: () => Promise<TemplateSummary | undefined>): Promise<string> {
  if (!(await canCurrentUserManageTemplates())) notFound();
  const template = await find();
  if (!template) notFound();
  return template.label;
}

async function openPage(stored: PageEntry): Promise<CanvasProps> {
  const edit = await canCurrentUserEditPage(stored);
  if (!edit) notFound();
  const specialType = registeredSpecialType(stored);

  return {
    key: String(stored.id),
    pageId: stored.id,
    canPublish: edit.canPublish,
    slugPrefix: nextpressRegistries.pageTypes.get(stored.pageType)?.slug,
    specialTypes: await specialTypeChoices(stored.pageType),
    ...(await sharedProps(
      stored.pageType,
      {
        id: stored.id,
        title: stored.title,
        slug: stored.slug,
        authorId: stored.authorId,
        pageType: stored.pageType,
        status: stored.status,
        createdAt: stored.createdAt,
        ...(specialType !== undefined && { specialType }),
        options: pageOptionsFor(stored.pageType, stored.meta),
      },
      await pageLayoutStylesheet(stored.pageType)
    )),
  };
}

// Only a site owner converts a page, and only a core page can hold a type.
async function specialTypeChoices(pageType: string): Promise<SpecialTypeChoice[] | undefined> {
  if (pageType !== CORE_PAGE_TYPE || !(await canCurrentUserManageOptions())) return undefined;
  return nextpressRegistries.specialPages.declared().map(({ name, label }) => ({ name, label }));
}

async function newPage(pageType: string): Promise<CanvasProps> {
  const declaration = nextpressRegistries.pageTypes.get(pageType);
  if (!declaration) notFound();

  // The menu hides "Add New" for a type you cannot edit; this is the same gate
  // on the URL that link points at. The create access also carries the author
  // a new page takes, so the session is not read again for it.
  const create = await canCurrentUserCreatePageOfType(declaration.name);
  if (!create) notFound();

  const start = await newPageStart(pageType);
  const composed = await composePage({ pageType, content: start.content, elements: [] });
  const label = layoutLabel(composed.templateName);

  return {
    key: `new:${declaration.name}`,
    canPublish: create.canPublish,
    slugPrefix: declaration.slug,
    specialTypes: await specialTypeChoices(pageType),
    template: composed.tree.length > 0 ? composed.tree : undefined,
    templateStyles: start.styleSettings,
    newPage: {
      pageType: declaration.name,
      authorId: create.authorId,
      canPublish: create.canPublish,
      ...(composed.templateName !== undefined && { templateName: composed.templateName }),
      hasLayout: composed.hasLayout,
      hasRegion: composed.hasRegion,
      ...(label !== undefined && { layoutLabel: label }),
    },
    ...(await sharedProps(
      pageType,
      { title: "", slug: "", authorId: create.authorId, pageType, status: "draft", createdAt: new Date(), options: {} },
      await pageLayoutStylesheet(pageType)
    )),
  };
}

async function openLayout(pageType: string): Promise<CanvasProps> {
  const name = await templateLabel(() => findTemplate(pageType, LAYOUT));
  const layout = await loadLayout(pageType);

  return {
    key: `layout:${pageType}`,
    templateEditor: {
      pageType,
      templateType: LAYOUT,
      templateName: pageType,
      name,
      content: layout.content,
      styleSettings: layout.styleSettings,
      lockLayout: false,
      saveLabel: "Save layout",
      save: saveLayout,
      defaults: await layoutDefault(pageType),
    },
    ...(await sharedProps(pageType, templatePage(pageType))),
  };
}

function routableTaxonomies(): ArchiveTaxonomyChoice[] {
  return nextpressRegistries.taxonomies
    .values()
    .filter((taxonomy) => taxonomy.routable)
    .map((taxonomy) => ({ name: taxonomy.name, label: taxonomyLabel(taxonomy) }));
}

// `name` is the taxonomy, or CORE_ARCHIVE for the core archive. An archive has no page
// type, so the editor starts from the core page type's context.
async function openArchiveLayout(name: string): Promise<CanvasProps> {
  const label = await templateLabel(() => findArchiveTemplate(name));
  const layout = await loadArchiveLayout(name);

  return {
    key: `archive:${name}`,
    templateEditor: {
      pageType: name,
      templateType: ARCHIVE,
      templateName: name,
      name: label,
      content: layout.content,
      styleSettings: layout.styleSettings,
      lockLayout: false,
      saveLabel: "Save archive layout",
      save: saveArchiveLayout,
      defaults: await archiveDefault(name),
      // Only the core archive picks its taxonomy: a taxonomy's own editor has that one.
      ...(name === CORE_ARCHIVE && { archiveTaxonomies: routableTaxonomies() }),
    },
    ...(await sharedProps(CORE_PAGE_TYPE, templatePage(CORE_PAGE_TYPE))),
  };
}

async function openPageTemplate(pageType: string): Promise<CanvasProps> {
  const name = await templateLabel(() => findTemplate(pageType, PAGE));
  const stored = await loadPageTemplate(pageType);
  const inLayout = await composePage({ pageType, content: stored?.content ?? [], elements: [] });
  const defaults = pageTemplateDefault(pageType);
  const defaultsInLayout = await composePage({ pageType, content: defaults.content, elements: [] });

  return {
    key: `page:${pageType}`,
    templateEditor: {
      pageType,
      templateType: PAGE,
      // The layout that renders a page of this type: its own, else the core layout.
      templateName: inLayout.templateName ?? CORE_PAGE_TYPE,
      name,
      content: inLayout.tree,
      styleSettings: stored?.styleSettings ?? {},
      lockLayout: true,
      saveLabel: "Save page template",
      save: savePageTemplate,
      defaults: { content: defaultsInLayout.tree, styleSettings: defaults.styleSettings },
    },
    ...(await sharedProps(pageType, templatePage(pageType), await pageLayoutStylesheet(pageType))),
  };
}

// The page a template editor shows to the Context modal: none is open.
function templatePage(pageType: string): PageRequestContext["page"] {
  return { title: "", slug: "", authorId: "", pageType, status: "draft", createdAt: new Date(), options: {} };
}

// The layout editor has none: it draws the layout live from its own styles.
async function pageLayoutStylesheet(pageType: string): Promise<LayoutStylesheet | undefined> {
  return layoutStylesheet(await loadLayout(pageType));
}

// What every mode needs.
async function sharedProps(
  pageType: string,
  page: PageRequestContext["page"],
  layout?: LayoutStylesheet
): Promise<
  Pick<
    CanvasProps,
    | "elements"
    | "blockedElementIds"
    | "options"
    | "taxonomies"
    | "trashPages"
    | "assistant"
    | "assistantModels"
    | "stylesheets"
    | "canListUsers"
  >
> {
  // The term selects, one per taxonomy of the type.
  const taxonomies = await Promise.all(
    nextpressRegistries.taxonomies.forPageType(pageType).map(async (taxonomy) => ({
      name: taxonomy.name,
      label: taxonomyLabel(taxonomy),
      slug: taxonomy.slug,
      routable: taxonomy.routable,
      canAssign: (await allowedTaxonomy(taxonomy.name, "assign")) !== undefined,
    }))
  );

  // The open page for a signed-out visitor, as the Context modal starts.
  const canvasContext: PageRequestContext = {
    requestId: crypto.randomUUID(),
    data: {},
    page,
  };

  // Without the capability the chat is not shown, and the model lists stay on the server.
  const assistant = (await canCurrentUserUseBuilderAssistant()) ? assistantConfig() : undefined;
  const role = (await getCurrentUserRole()) ?? "";
  const roles = nextpressRegistries.roles;

  return {
    elements: pageElements().map(([id, config]) => serializeElement(id, config)),
    blockedElementIds: pageElements()
      .filter(([id, config]) => !roles.canPlaceElement(role, id, config.requiredRoles))
      .map(([id]) => id),
    options: nextpressRegistries.pageTypes.optionsFor(pageType),
    taxonomies,
    trashPages,
    assistant: assistant !== undefined,
    assistantModels: assistant && (await chosenModels(assistant)),
    stylesheets: await canvasStylesheets(canvasContext, layout),
    canListUsers: (await canCurrentUserListUsers()) !== undefined,
  };
}
