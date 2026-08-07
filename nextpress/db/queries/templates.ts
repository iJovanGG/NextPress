import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { templates, type TemplateWithStyles } from "../schema/templates";
import { collectElementIds, type RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import { ARCHIVE, LAYOUT, type TemplateType } from "NextPress/registries/types/templates";

export interface TemplateOptions {
  templateStylesheetPath?: string;
}

export interface StoredTemplate {
  source: string;
  content: RegionContent;
  elements: string[];
  styleSettings: StyleMap;
  templateOptions: TemplateOptions;
}

export async function findStoredTemplate(
  target: string,
  type: TemplateType
): Promise<StoredTemplate | undefined> {
  const [template] = await db
    .select()
    .from(templates)
    .where(and(eq(templates.target, target), eq(templates.type, type)))
    .limit(1);

  if (!template) return undefined;
  return {
    source: template.source,
    content: template.content,
    elements: template.elements,
    styleSettings: template.styleSettings,
    templateOptions: template.templateOptions,
  };
}

export interface StoredLayout extends StoredTemplate {
  target: string;
}

function storedLayoutFrom(template: TemplateWithStyles): StoredLayout {
  return {
    target: template.target,
    source: template.source,
    content: template.content,
    elements: template.elements,
    styleSettings: template.styleSettings,
    templateOptions: template.templateOptions,
  };
}

// A type with no stored layout is absent.
export async function findStoredLayouts(targets: string[]): Promise<StoredLayout[]> {
  const found = await db
    .select()
    .from(templates)
    .where(and(inArray(templates.target, targets), eq(templates.type, LAYOUT)));

  return found.map(storedLayoutFrom);
}

// A taxonomy with no stored archive layout is absent. The core archive is stored under CORE_ARCHIVE.
export async function findStoredArchiveLayouts(names: string[]): Promise<StoredLayout[]> {
  const found = await db
    .select()
    .from(templates)
    .where(and(inArray(templates.target, names), eq(templates.type, ARCHIVE)));

  return found.map(storedLayoutFrom);
}

export interface TemplateListing {
  target: string;
  type: TemplateType;
  content: RegionContent;
  // Whether the template stores style settings, which the list does not load.
  hasStyleSettings: boolean;
}

export async function listStoredTemplates(targets: string[]): Promise<TemplateListing[]> {
  if (targets.length === 0) return [];

  const listed = await db
    .select({
      target: templates.target,
      type: templates.type,
      content: templates.content,
      hasStyleSettings: sql<boolean>`${templates.styleSettings} <> '{}'::jsonb`,
    })
    .from(templates)
    .where(inArray(templates.target, targets))
    .orderBy(asc(templates.target), asc(templates.type));

  return listed.map((template) => ({
    target: template.target,
    type: template.type,
    content: template.content,
    hasStyleSettings: template.hasStyleSettings,
  }));
}

export async function saveTemplateContent(
  target: string,
  type: TemplateType,
  source: string,
  content: RegionContent,
  styleSettings: StyleMap = {},
  templateOptions: TemplateOptions = {},
  executor: DbExecutor = db
): Promise<void> {
  const now = new Date();
  const elements = collectElementIds(content);

  await executor
    .insert(templates)
    .values({
      target,
      type,
      source,
      content,
      elements,
      styleSettings,
      templateOptions,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [templates.target, templates.type],
      set: { content, elements, styleSettings, templateOptions, updatedAt: now },
    });
}

// Deletes the stored template. Returns the options it held.
export async function clearStoredTemplate(
  target: string,
  type: TemplateType,
  executor: DbExecutor = db
): Promise<{ templateStylesheetPath?: string } | undefined> {
  const [previous] = await executor
    .delete(templates)
    .where(and(eq(templates.target, target), eq(templates.type, type)))
    .returning({ templateOptions: templates.templateOptions });

  return previous?.templateOptions;
}
