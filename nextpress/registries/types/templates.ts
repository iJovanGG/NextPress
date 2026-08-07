import type { CanvasNode } from "NextPress/documents/tree";
import type { RegionContent } from "NextPress/documents/regions";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { DefaultContent, DefaultTree } from "NextPress/registries/types/defaultFiles";

export const LAYOUT = "layout";
export const PAGE = "page";
export const ARCHIVE = "archive";

// The `target` name the core archive is stored under. No taxonomy name can be it.
export const CORE_ARCHIVE = "*";

export type TemplateType = typeof LAYOUT | typeof PAGE | typeof ARCHIVE;

export interface LoadedTemplateOptions {
  // The saved CSS file on R2, as stored with the template.
  templateStylesheetPath?: string;
  // Minified CSS compiled from a default styles file. Held in memory only.
  templateStylesheetContent?: string;
}

// A layout holds its tree, a page template its content by region.
export interface LoadedTemplate<Content extends RegionContent = CanvasNode[]> {
  content: Content;
  styleSettings: StyleMap;
  templateOptions: LoadedTemplateOptions;
}

interface TemplateIdentity {
  pageType: string;
  // The owning addon key, and the addon name that qualifies bare element ids.
  owner: string;
  source: string;
}

export interface LayoutDeclaration extends TemplateIdentity {
  type: typeof LAYOUT;
  // What the layout holds while nothing is stored.
  loadedDefault?: DefaultTree;
}

export interface PageTemplateDeclaration extends TemplateIdentity {
  type: typeof PAGE;
  // What a new page of the type starts with while nothing is stored.
  loadedDefault?: DefaultContent;
}

// The archive layout of a taxonomy, or of core under CORE_ARCHIVE.
export interface ArchiveLayoutDeclaration {
  taxonomy: string;
  owner: string;
  source: string;
  // What the archive layout holds while nothing is stored.
  loadedDefault?: DefaultTree;
}

// One template of one page type, as the page type declares it.
export type TemplateDeclaration = LayoutDeclaration | PageTemplateDeclaration;
