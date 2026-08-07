import { randomUUID } from "node:crypto";
import { contentHash } from "NextPress/helpers/hash";
import { deleteObject, putObject } from "NextPress/media/storage";
import { isRegionMap, type RegionContent } from "NextPress/documents/regions";
import {
  PAGE_STYLESHEET_OPTION,
  type PageMeta,
} from "NextPress/registries/types/pageTypes";
import { pageCss, type StyledNode } from "NextPress/page-builder/element-settings/pageCss";
import { withHostSettings } from "NextPress/page-builder/element-settings/styleSettings";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { cleanStyleMap, type StyleMap } from "NextPress/documents/styleMap";
import { treeNodes } from "NextPress/documents/tree";
import { VIEWPORT_IDS } from "NextPress/page-builder/viewports";

// The version is in the URL, so the object itself never changes for a URL.
export const CACHE_CONTROL = "public, max-age=31536000, immutable";

const UUID_CSS = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.css";

export interface PageStylesheet {
  key: string;
  css: string;
}

// The R2 key inside a stored path, without its version, or undefined for
// anything that is not a stylesheet under `prefix`.
export function storedStylesheetKey(prefix: string, path: string | undefined): string | undefined {
  const key = path?.split("?")[0];
  return key && new RegExp(`^${prefix}/${UUID_CSS}$`).test(key) ? key : undefined;
}

// After a commit a failure leaves an unused file that nothing links to, so it
// is logged rather than thrown.
export async function deleteStoredStylesheet(prefix: string, path: string | undefined): Promise<void> {
  const key = storedStylesheetKey(prefix, path);
  if (!key) return;

  try {
    await deleteObject(key);
  } catch (error) {
    console.error(`[nextpress] could not delete the ${prefix} stylesheet`, error);
  }
}

// The R2 key the meta records, without its version.
function storedKey(meta: PageMeta): string | undefined {
  const value = meta[PAGE_STYLESHEET_OPTION];
  return storedStylesheetKey("page", typeof value === "string" ? value : undefined);
}

function fieldsOf(elementId: string) {
  const element = nextpressRegistries.elements.get(elementId);
  return withHostSettings(element?.settings, element?.styleSettings);
}

// The nodes of the content, parents first, in the order of the page, with
// the settings of their elements.
export function contentNodes(content: RegionContent): StyledNode[] {
  return treeNodes(isRegionMap(content) ? Object.values(content).flat() : content).map((node) => ({
    key: node.key,
    elementId: node.elementId,
    settings: node.settings,
    fields: fieldsOf(node.elementId),
  }));
}

// The submitted style map, with only the nodes of `content` and the known
// viewports and settings.
export function pageStyleSettings(raw: unknown, content: RegionContent): StyleMap {
  return cleanStyleMap(raw, {
    nodeElements: new Map(contentNodes(content).map((node) => [node.key, node.elementId])),
    viewportIds: VIEWPORT_IDS,
    isViewportKey: (key, elementId) => fieldsOf(elementId).some((field) => field.key === key && field.perViewport),
    isNodeKey: (key, elementId) => fieldsOf(elementId).some((field) => field.key === key && field.ignoreViewport),
    isHoverKey: (key, elementId) => fieldsOf(elementId).some((field) => field.key === key && field.hasHover),
    isDarkKey: (key, elementId) => fieldsOf(elementId).some((field) => field.key === key && field.supportsDarkmode),
  });
}

// Generated from the stored style map, never taken from the client. A page
// keeps its file across saves; one with no file yet gets a new uuid.
export function pageStylesheetFor(
  content: RegionContent,
  styles: StyleMap,
  stored: PageMeta
): PageStylesheet | undefined {
  const css = pageCss(styles, contentNodes(content));
  if (!css) return undefined;
  return { key: storedKey(stored) ?? `page/${randomUUID()}.css`, css };
}

// A page must never publish without its styles, so a failed upload fails the
// save with this error.
export class PageStylesheetError extends Error {}

export async function uploadPageStylesheet({ key, css }: PageStylesheet): Promise<void> {
  try {
    await putObject(key, css, "text/css", CACHE_CONTROL);
  } catch (error) {
    console.error("[nextpress] could not upload the page stylesheet", error);
    throw new PageStylesheetError("Could not store the page stylesheet.");
  }
}

// The meta with the stylesheet entry set, or removed when there is none.
export function withPageStylesheet(
  meta: PageMeta,
  stylesheet: PageStylesheet | undefined
): PageMeta {
  const rest = { ...meta };
  delete rest[PAGE_STYLESHEET_OPTION];
  if (!stylesheet) return rest;

  return { ...rest, [PAGE_STYLESHEET_OPTION]: `${stylesheet.key}?v=${contentHash([stylesheet.css])}` };
}

// Deletes the file the meta records, if any.
export async function deletePageStylesheet(meta: PageMeta): Promise<void> {
  const value = meta[PAGE_STYLESHEET_OPTION];
  await deleteStoredStylesheet("page", typeof value === "string" ? value : undefined);
}
