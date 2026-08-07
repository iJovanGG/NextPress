import { listStoredTemplates, type TemplateListing } from "NextPress/db/queries/templates";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { hasContent, type RegionContent } from "NextPress/documents/regions";
import { declaredArchive } from "NextPress/templates/loadArchiveLayout";
import { declaredLayout } from "NextPress/templates/loadTemplates";
import {
  ARCHIVE,
  CORE_ARCHIVE,
  LAYOUT,
  PAGE,
  type ArchiveLayoutDeclaration,
  type TemplateDeclaration,
  type TemplateType,
} from "NextPress/registries/types/templates";

export interface TemplateSummary {
  pageType: string;
  type: TemplateType;
  label: string;
  source: string;
  // True when the template stores content or style settings.
  altered: boolean;
  // A layout with no stored content and no default renders in the core layout.
  usesPageLayout: boolean;
  // An archive layout with no stored content and no default renders in the core archive.
  usesCoreArchive: boolean;
}

function summarise(entry: TemplateDeclaration, stored: TemplateListing | undefined): TemplateSummary {
  return {
    pageType: entry.pageType,
    type: entry.type,
    label: templateLabel(entry),
    source: entry.source,
    altered: stored !== undefined && (hasContent(stored.content) || stored.hasStyleSettings),
    usesPageLayout: usesPageLayout(entry, stored?.content),
    usesCoreArchive: false,
  };
}

function summariseArchive(entry: ArchiveLayoutDeclaration, stored: TemplateListing | undefined): TemplateSummary {
  const isCore = entry.taxonomy === CORE_ARCHIVE;

  return {
    pageType: entry.taxonomy,
    type: ARCHIVE,
    label: archiveLabel(entry),
    source: entry.source,
    altered: stored !== undefined && (hasContent(stored.content) || stored.hasStyleSettings),
    usesPageLayout: false,
    usesCoreArchive: !isCore && !declaredArchive(entry.taxonomy) && !hasContent(stored?.content),
  };
}

// "Category · Archive", and "Archive" for core.
function archiveLabel(entry: ArchiveLayoutDeclaration): string {
  const taxonomy = nextpressRegistries.taxonomies.get(entry.taxonomy);
  if (!taxonomy) return "Archive";
  return `${taxonomy.label ?? taxonomy.pluralLabel ?? taxonomy.name} · Archive`;
}

function usesPageLayout(entry: TemplateDeclaration, content: RegionContent | undefined): boolean {
  return (
    entry.type === LAYOUT &&
    entry.pageType !== CORE_PAGE_TYPE &&
    !declaredLayout(entry.pageType) &&
    !hasContent(content)
  );
}

const TYPE_LABELS: Record<TemplateType, string> = { [LAYOUT]: "Layout", [PAGE]: "Page", [ARCHIVE]: "Archive" };

// "Post · Layout".
function templateLabel(entry: TemplateDeclaration): string {
  const pageType = nextpressRegistries.pageTypes.get(entry.pageType);
  return `${pageType?.label ?? entry.pageType} · ${TYPE_LABELS[entry.type]}`;
}

// Registered entries are the inventory. A stored template of a page type that nothing
// registers any more is not listed -- it is unreachable, and only kept so a
// reactivated addon finds its settings again.
export async function listTemplates(
  source?: string | string[]
): Promise<TemplateSummary[]> {
  const wanted =
    source === undefined
      ? undefined
      : new Set(Array.isArray(source) ? source : [source]);

  const inSource = (entry: { source: string }) => wanted === undefined || wanted.has(entry.source);
  const entries = nextpressRegistries.pageTypes.templates().filter(inSource);
  const archives = nextpressRegistries.taxonomies.archiveLayoutEntries().filter(inSource);

  const storedTemplates = await listStoredTemplates([
    ...entries.map((entry) => entry.pageType),
    ...archives.map((entry) => entry.taxonomy),
  ]);
  const storedOf = (name: string, type: TemplateType) =>
    storedTemplates.find((stored) => stored.target === name && stored.type === type);

  return [
    ...entries.map((entry) => summarise(entry, storedOf(entry.pageType, entry.type))),
    ...archives.map((entry) => summariseArchive(entry, storedOf(entry.taxonomy, ARCHIVE))),
  ].sort(
    (a, b) =>
      a.source.localeCompare(b.source) ||
      a.pageType.localeCompare(b.pageType) ||
      a.type.localeCompare(b.type)
  );
}

// One layout or page template by its identity. Undefined when nothing registers it -- a
// stored template alone is not enough.
export async function findTemplate(
  pageType: string,
  type: Exclude<TemplateType, typeof ARCHIVE>
): Promise<TemplateSummary | undefined> {
  const storedTemplates = await listStoredTemplates([pageType]);
  const stored = storedTemplates.find((template) => template.type === type);

  const entry = nextpressRegistries.pageTypes.template(pageType, type);
  return entry && summarise(entry, stored);
}

// The archive layout of a taxonomy, or of core under CORE_ARCHIVE. Undefined when
// nothing registers it.
export async function findArchiveTemplate(taxonomyName: string): Promise<TemplateSummary | undefined> {
  const storedTemplates = await listStoredTemplates([taxonomyName]);
  const stored = storedTemplates.find((template) => template.type === ARCHIVE);

  const archive = nextpressRegistries.taxonomies.archiveLayout(taxonomyName);
  return archive && summariseArchive(archive, stored);
}

export interface TemplateTableRow {
  pageType: string;
  type: TemplateType;
  label: string;
  source: string;
  altered: boolean;
  usesPageLayout: boolean;
  usesCoreArchive: boolean;
}

export function toTemplateTableRows(
  templates: TemplateSummary[]
): TemplateTableRow[] {
  return templates.map((template) => ({
    pageType: template.pageType,
    type: template.type,
    label: template.label,
    source: template.source,
    altered: template.altered,
    usesPageLayout: template.usesPageLayout,
    usesCoreArchive: template.usesCoreArchive,
  }));
}
