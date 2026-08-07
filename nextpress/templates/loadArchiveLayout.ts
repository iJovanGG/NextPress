import { findStoredArchiveLayouts, type StoredLayout } from "NextPress/db/queries/templates";
import { cachedStoredArchiveLayouts } from "NextPress/page-content/cachedLayouts";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { DefaultTree } from "NextPress/registries/types/defaultFiles";
import { CORE_ARCHIVE, type LoadedTemplate } from "NextPress/registries/types/templates";
import {
  contentAndStyles,
  defaultTemplateOptions,
  storedLayoutOf,
  type ContentAndStyles,
  type LoadedLayout,
} from "./loadTemplates";

// The default of a registered archive layout: the active theme's, else the taxonomy's
// own. Undefined for a name nothing registers, whatever the theme names.
export function declaredArchive(name: string): DefaultTree | undefined {
  const entry = nextpressRegistries.taxonomies.archiveLayout(name);
  if (!entry) return undefined;
  return nextpressRegistries.theme.archiveLayoutDefault(name) ?? entry.loadedDefault;
}

function declaredArchiveOf(name: string): LoadedTemplate | undefined {
  const declared = declaredArchive(name);
  if (!declared) return undefined;
  return {
    content: declared.content,
    styleSettings: declared.styleSettings,
    templateOptions: defaultTemplateOptions(declared),
  };
}

// The taxonomy's stored archive layout with content, its declared default, the
// stored core archive with content, the core declared default, then an empty tree.
function resolveArchiveLayout(taxonomyName: string, stored: StoredLayout[]): LoadedLayout {
  const own = storedLayoutOf(taxonomyName, stored) ?? declaredArchiveOf(taxonomyName);
  if (own) return { ...own, templateName: taxonomyName };

  const core = storedLayoutOf(CORE_ARCHIVE, stored) ?? declaredArchiveOf(CORE_ARCHIVE);
  if (core) return { ...core, templateName: CORE_ARCHIVE };

  return { content: [], styleSettings: {}, templateOptions: {} };
}

// One query reads both stored layouts.
function archiveNames(taxonomyName: string): string[] {
  return [...new Set([taxonomyName, CORE_ARCHIVE])];
}

// Reads the database, so the builder never saves against a layout that another server changed.
export async function loadArchiveLayout(taxonomyName: string): Promise<LoadedLayout> {
  const stored = await findStoredArchiveLayouts(archiveNames(taxonomyName));
  return resolveArchiveLayout(taxonomyName, stored);
}

// The public render only.
export async function loadRenderArchiveLayout(taxonomyName: string): Promise<LoadedLayout> {
  const stored = await cachedStoredArchiveLayouts(archiveNames(taxonomyName));
  return resolveArchiveLayout(taxonomyName, stored);
}

// What the archive layout holds with nothing stored: the declared default, else the
// core archive as it resolves.
export async function archiveDefault(taxonomyName: string): Promise<ContentAndStyles> {
  const declared = declaredArchive(taxonomyName);
  if (declared) return contentAndStyles(declared);

  const core = await loadArchiveLayout(CORE_ARCHIVE);
  return { content: core.content, styleSettings: core.styleSettings };
}

// What saving this archive layout is measured against: its stored layout, else its
// declared default, else the core declared default. Another archive's stored layout
// never counts.
export async function archiveBaseline(taxonomyName: string): Promise<ContentAndStyles> {
  const stored = storedLayoutOf(taxonomyName, await findStoredArchiveLayouts([taxonomyName]));
  if (stored) return { content: stored.content, styleSettings: stored.styleSettings };

  for (const name of [taxonomyName, CORE_ARCHIVE]) {
    const declared = declaredArchive(name);
    if (declared) return contentAndStyles(declared);
  }

  return { content: [], styleSettings: {} };
}
