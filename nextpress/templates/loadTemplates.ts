import { findStoredLayouts, findStoredTemplate, type StoredLayout } from "NextPress/db/queries/templates";
import { cachedStoredLayouts } from "NextPress/page-content/cachedLayouts";
import type { CanvasNode } from "NextPress/documents/tree";
import { hasContent, type RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import type { DefaultTree } from "NextPress/registries/types/defaultFiles";
import { PAGE, type LoadedTemplate, type LoadedTemplateOptions } from "NextPress/registries/types/templates";

export function defaultTemplateOptions(declared: DefaultTree): LoadedTemplateOptions {
  return declared.css ? { templateStylesheetContent: declared.css } : {};
}

// Undefined when the type stores no layout or its stored layout has no content.
export function storedLayoutOf(target: string, storedLayouts: StoredLayout[]): LoadedTemplate | undefined {
  const stored = storedLayouts.find((layout) => layout.target === target);
  if (!stored || !Array.isArray(stored.content) || stored.content.length === 0) return undefined;
  return { content: stored.content, styleSettings: stored.styleSettings, templateOptions: stored.templateOptions };
}

// The default of a registered page type's layout: the active theme's, else the page
// type's own. Undefined for a type nothing registers, whatever the theme names.
export function declaredLayout(pageType: string): DefaultTree | undefined {
  const entry = nextpressRegistries.pageTypes.layout(pageType);
  if (!entry) return undefined;
  return nextpressRegistries.theme.layoutDefault(pageType) ?? entry.loadedDefault;
}

// The stored layout with content first, then the declared default. No fallback to
// another type.
function layoutOf(pageType: string, storedLayouts: StoredLayout[]): LoadedTemplate | undefined {
  if (!nextpressRegistries.pageTypes.layout(pageType)) return undefined;

  const stored = storedLayoutOf(pageType, storedLayouts);
  if (stored) return stored;

  const declared = declaredLayout(pageType);
  if (!declared) return undefined;
  return {
    content: declared.content,
    styleSettings: declared.styleSettings,
    templateOptions: defaultTemplateOptions(declared),
  };
}

// The starting content of a new page of the type: the stored page template with
// content, else the declared default. No stylesheet.
export async function loadPageTemplate(pageType: string): Promise<LoadedTemplate<RegionContent> | undefined> {
  const entry = nextpressRegistries.pageTypes.pageTemplate(pageType);
  if (!entry) return undefined;

  const stored = await findStoredTemplate(pageType, PAGE);
  if (stored && hasContent(stored.content)) {
    return { content: stored.content, styleSettings: stored.styleSettings, templateOptions: {} };
  }

  const declared = entry.loadedDefault;
  if (!declared) return undefined;
  return { content: declared.content, styleSettings: declared.styleSettings, templateOptions: {} };
}

// The page type whose layout was loaded is `templateName`, absent when no layout has content.
export type LoadedLayout = LoadedTemplate & { templateName?: string };

// A type with no layout of its own gets the core page layout, so that a change to it
// reaches every such type.
function resolveLayout(pageType: string, storedLayouts: StoredLayout[]): LoadedLayout {
  const own = layoutOf(pageType, storedLayouts);
  if (own) return { ...own, templateName: pageType };

  if (pageType !== CORE_PAGE_TYPE) {
    const core = layoutOf(CORE_PAGE_TYPE, storedLayouts);
    if (core) return { ...core, templateName: CORE_PAGE_TYPE };
  }

  return { content: [], styleSettings: {}, templateOptions: {} };
}

// One query reads the stored layouts of both types.
function layoutTargets(pageType: string): string[] {
  return [...new Set([pageType, CORE_PAGE_TYPE])];
}

// Reads the database, so the builder never saves against a layout that another server changed.
export async function loadLayout(pageType: string): Promise<LoadedLayout> {
  const storedLayouts = await findStoredLayouts(layoutTargets(pageType));
  return resolveLayout(pageType, storedLayouts);
}

// The public render only.
export async function loadRenderLayout(pageType: string): Promise<LoadedLayout> {
  const storedLayouts = await cachedStoredLayouts(layoutTargets(pageType));
  return resolveLayout(pageType, storedLayouts);
}

// The path has priority over compiled content.
export function layoutStylesheet(
  template: LoadedTemplate
): { path: string } | { content: string } | undefined {
  const { templateStylesheetPath, templateStylesheetContent } = template.templateOptions;
  if (templateStylesheetPath) return { path: templateStylesheetPath };
  if (templateStylesheetContent) return { content: templateStylesheetContent };
  return undefined;
}

export interface ContentAndStyles {
  content: CanvasNode[];
  styleSettings: StyleMap;
}

// Without the compiled CSS, which only rendering needs.
export function contentAndStyles(declared: DefaultTree): ContentAndStyles {
  return { content: declared.content, styleSettings: declared.styleSettings };
}

// What the layout holds with nothing stored: the declared default, else the core page
// layout as it resolves.
export async function layoutDefault(pageType: string): Promise<ContentAndStyles> {
  const declared = declaredLayout(pageType);
  if (declared) return contentAndStyles(declared);

  const core = await loadLayout(CORE_PAGE_TYPE);
  return { content: core.content, styleSettings: core.styleSettings };
}

// What saving this type's layout is measured against: its stored template, else its
// declared default, else the core declared default. Another type's stored template
// never counts.
export async function layoutBaseline(pageType: string): Promise<ContentAndStyles> {
  const storedLayouts = await findStoredLayouts([pageType]);
  const stored = storedLayoutOf(pageType, storedLayouts);
  if (stored) return { content: stored.content, styleSettings: stored.styleSettings };

  for (const type of [pageType, CORE_PAGE_TYPE]) {
    const declared = declaredLayout(type);
    if (declared) return contentAndStyles(declared);
  }

  return { content: [], styleSettings: {} };
}

// The declared default, else an empty template.
export function pageTemplateDefault(pageType: string): { content: RegionContent; styleSettings: StyleMap } {
  const declared = nextpressRegistries.pageTypes.pageTemplate(pageType)?.loadedDefault;
  return declared ?? { content: [], styleSettings: {} };
}
