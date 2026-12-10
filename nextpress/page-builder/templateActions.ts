"use server";

import { randomUUID } from "node:crypto";
import { contentHash } from "NextPress/helpers/hash";
import { revalidatePath } from "next/cache";
import { purgeCdnTag } from "NextPress/cdn/cdnTags";
import { getCurrentUserRole } from "NextPress/authorization/roles";
import { blockedElementsError } from "NextPress/page-builder/blockedElements";
import { invalidFilterError } from "NextPress/filters/invalidFilterError";
import { newPageStart } from "NextPress/templates/newPageStart";
import { canCurrentUserManageTemplates } from "NextPress/guards/sectionGuards";
import { clearStoredTemplate, findStoredTemplate, saveTemplateContent } from "NextPress/db/queries/templates";
import { pageContentTransaction } from "NextPress/page-content/pageContentNotify";
import { putObject } from "NextPress/media/storage";
import { CACHE_CONTROL, deleteStoredStylesheet, pageStyleSettings } from "NextPress/page-builder/pageStylesheet";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { ARCHIVE, LAYOUT, PAGE, type TemplateType } from "NextPress/registries/types/templates";
import { archiveBaseline, archiveDefault } from "NextPress/templates/loadArchiveLayout";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { findPageById, isPageListed, listPagesPaged } from "NextPress/db/queries/pages";
import { listTermOptions, type TermOption } from "NextPress/db/queries/terms";
import { canCurrentUserListPageType } from "NextPress/guards/pageGuards";
import { registeredSpecialType } from "NextPress/special-pages/specialPageProtection";
import {
  SIMULATION_PAGES_PER_PAGE,
  simulatedPage,
  type SimulatedTemplatePage,
  type TemplatePage,
} from "./simulationPages";
import { extractRegions, regionNameConflicts } from "NextPress/documents/regions";
import { templateCss } from "NextPress/templates/templateCss";
import { sameLayout, sameRegions } from "NextPress/templates/sameTemplate";
import { layoutBaseline, layoutDefault, loadLayout, pageTemplateDefault } from "NextPress/templates/loadTemplates";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

export interface SaveTemplateInput {
  pageType: string;
  // The tree as the builder holds it.
  content: CanvasNode[];
  // Entries for nodes not in `content` are dropped.
  styleSettings: StyleMap;
}

export type TemplateActionResult = { ok: true } | { ok: false; error: string };

// Clears the stored tree when it equals the default, else stores it with a new
// stylesheet file. The old file is deleted once the template no longer points at it.
async function storeTree(
  tree: { name: string; type: TemplateType; source: string; content: CanvasNode[]; styleSettings: StyleMap },
  isDefault: boolean
): Promise<void> {
  const { name, type, source, content, styleSettings } = tree;
  let replaced: string | undefined;

  if (isDefault) {
    const cleared = await pageContentTransaction((tx) => clearStoredTemplate(name, type, tx));
    replaced = cleared?.templateStylesheetPath;
  } else {
    replaced = (await findStoredTemplate(name, type))?.templateOptions.templateStylesheetPath;

    // Before the write, so a failed upload leaves the template as it was.
    const css = templateCss(content, styleSettings);
    let templateStylesheetPath: string | undefined;
    if (css) {
      const key = `template/${randomUUID()}.css`;
      await putObject(key, css, "text/css", CACHE_CONTROL);
      templateStylesheetPath = `${key}?v=${contentHash([css])}`;
    }

    const templateOptions = templateStylesheetPath ? { templateStylesheetPath } : {};
    await pageContentTransaction((tx) =>
      saveTemplateContent(name, type, source, content, styleSettings, templateOptions, tx)
    );
  }

  await deleteStoredStylesheet("template", replaced);
}

// Pages store their content by region name, so two regions of one name would share it.
function duplicateRegionError(content: CanvasNode[]): string | undefined {
  const names = regionNameConflicts(content);
  if (names.length === 0) return undefined;

  const quoted = names.map((name) => `"${name}"`).join(", ");
  return `More than one region is named ${quoted}. Give each region its own name.`;
}

export async function saveLayout(input: SaveTemplateInput): Promise<TemplateActionResult> {
  if (!(await canCurrentUserManageTemplates())) return { ok: false, error: "Not allowed." };

  const entry = nextpressRegistries.pageTypes.layout(input.pageType);
  if (!entry) return { ok: false, error: "That layout is not available." };
  if (!Array.isArray(input.content)) return { ok: false, error: "The layout is not valid." };

  const { content } = input;
  const duplicateRegion = duplicateRegionError(content);
  if (duplicateRegion) return { ok: false, error: duplicateRegion };
  const styleSettings = pageStyleSettings(input.styleSettings, content);

  const blocked = blockedElementsError((await getCurrentUserRole()) ?? "", { content, styleSettings }, await layoutBaseline(input.pageType));
  if (blocked) return { ok: false, error: blocked };
  const badFilter = invalidFilterError(content);
  if (badFilter) return { ok: false, error: badFilter };

  try {
    const isDefault = sameLayout({ content, styleSettings }, await layoutDefault(input.pageType));
    await storeTree({ name: input.pageType, type: LAYOUT, source: entry.source, content, styleSettings }, isDefault);
  } catch (error) {
    console.error("[nextpress] saveLayout failed", error);
    return { ok: false, error: "Could not save the layout." };
  }

  // `pageType` also covers pages that the core layout rendered until this first save.
  await purgeCdnTag("layout", input.pageType);
  await purgeCdnTag("pageType", input.pageType);

  revalidatePath("/cpanel/templates");
  return { ok: true };
}

// `pageType` holds the taxonomy name, or CORE_ARCHIVE for the core archive.
export async function saveArchiveLayout(input: SaveTemplateInput): Promise<TemplateActionResult> {
  if (!(await canCurrentUserManageTemplates())) return { ok: false, error: "Not allowed." };

  const entry = nextpressRegistries.taxonomies.archiveLayout(input.pageType);
  if (!entry) return { ok: false, error: "That archive layout is not available." };
  if (!Array.isArray(input.content)) return { ok: false, error: "The archive layout is not valid." };

  const { content } = input;
  const styleSettings = pageStyleSettings(input.styleSettings, content);

  const baseline = await archiveBaseline(input.pageType);
  const blocked = blockedElementsError((await getCurrentUserRole()) ?? "", { content, styleSettings }, baseline);
  if (blocked) return { ok: false, error: blocked };
  const badFilter = invalidFilterError(content);
  if (badFilter) return { ok: false, error: badFilter };

  try {
    const isDefault = sameLayout({ content, styleSettings }, await archiveDefault(input.pageType));
    await storeTree({ name: input.pageType, type: ARCHIVE, source: entry.source, content, styleSettings }, isDefault);
  } catch (error) {
    console.error("[nextpress] saveArchiveLayout failed", error);
    return { ok: false, error: "Could not save the archive layout." };
  }

  await purgeCdnTag("archiveLayout", input.pageType);

  revalidatePath("/cpanel/templates");
  return { ok: true };
}

// Stores the content of the regions only; the layout is not part of it.
export async function savePageTemplate(input: SaveTemplateInput): Promise<TemplateActionResult> {
  if (!(await canCurrentUserManageTemplates())) return { ok: false, error: "Not allowed." };

  const entry = nextpressRegistries.pageTypes.pageTemplate(input.pageType);
  if (!entry) return { ok: false, error: "That page template is not available." };
  if (!Array.isArray(input.content)) return { ok: false, error: "The page template is not valid." };

  const content = extractRegions(input.content);
  const styleSettings = pageStyleSettings(input.styleSettings, content);

  const blocked = blockedElementsError((await getCurrentUserRole()) ?? "", { content, styleSettings }, await newPageStart(input.pageType));
  if (blocked) return { ok: false, error: blocked };
  const badFilter = invalidFilterError(content);
  if (badFilter) return { ok: false, error: badFilter };

  try {
    const layout = (await loadLayout(input.pageType)).content;
    const isDefault = sameRegions({ content, styleSettings }, pageTemplateDefault(input.pageType), layout);
    if (isDefault) {
      await pageContentTransaction((tx) => clearStoredTemplate(input.pageType, PAGE, tx));
    } else {
      await pageContentTransaction((tx) =>
        saveTemplateContent(input.pageType, PAGE, entry.source, content, styleSettings, {}, tx)
      );
    }
  } catch (error) {
    console.error("[nextpress] savePageTemplate failed", error);
    return { ok: false, error: "Could not save the page template." };
  }

  revalidatePath("/cpanel/templates");
  return { ok: true };
}

async function usesCoreLayout(pageType: string): Promise<boolean> {
  const layout = await loadLayout(pageType);
  return layout.templateName === CORE_PAGE_TYPE;
}

// The page types whose pages the edited template renders: the core layout renders
// every type that has no layout of its own.
async function renderedPageTypes(templateType: TemplateType, pageType: string): Promise<string[]> {
  if (templateType !== LAYOUT || pageType !== CORE_PAGE_TYPE) return [pageType];

  const rendered = new Set([CORE_PAGE_TYPE]);
  for (const pageTypeDecl of nextpressRegistries.pageTypes.declared()) {
    if (await usesCoreLayout(pageTypeDecl.name)) rendered.add(pageTypeDecl.name);
  }
  return [...rendered];
}

// One list page of the pages that the edited template renders and the caller sees in the pages list.
export async function searchTemplatePages(
  templateType: TemplateType,
  pageType: string,
  text: string,
  page: number
): Promise<{ pages: TemplatePage[]; total: number }> {
  if (!(await canCurrentUserManageTemplates())) throw new Error("[nextpress] not authorised");

  const scopes = [];
  for (const type of await renderedPageTypes(templateType, pageType)) {
    const access = await canCurrentUserListPageType(type);
    if (access) scopes.push({ pageType: type, visibility: access.visibility });
  }

  const listing = await listPagesPaged({
    scopes,
    search: text || undefined,
    page,
    perPage: SIMULATION_PAGES_PER_PAGE,
  });

  return {
    pages: listing.entries.map(({ id, title, pageType: type, status }) => ({ id, title, pageType: type, status })),
    total: listing.total,
  };
}

// One list page of the terms of a routable taxonomy, for the archive editor's Term select.
export async function searchArchiveTerms(
  taxonomyName: string,
  text: string,
  page: number
): Promise<{ options: TermOption[]; hasMore: boolean }> {
  if (!(await canCurrentUserManageTemplates())) throw new Error("[nextpress] not authorised");

  const taxonomy = nextpressRegistries.taxonomies.getRoutable(taxonomyName);
  if (!taxonomy) return { options: [], hasMore: false };

  return listTermOptions(taxonomy, { search: text || undefined, page });
}

// The page part of a simulated context, from a stored page. Undefined when the caller does not see the page in the pages list.
export async function loadTemplatePage(id: number): Promise<SimulatedTemplatePage | undefined> {
  if (!(await canCurrentUserManageTemplates())) throw new Error("[nextpress] not authorised");

  const stored = await findPageById(id);
  if (!stored) return undefined;

  const access = await canCurrentUserListPageType(stored.pageType);
  if (!access || !(await isPageListed(stored.id, access.visibility))) return undefined;

  return { ...simulatedPage({ ...stored, specialType: registeredSpecialType(stored) }), id: stored.id };
}
