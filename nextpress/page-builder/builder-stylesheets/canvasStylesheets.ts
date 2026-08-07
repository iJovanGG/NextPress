import { readFile } from "node:fs/promises";
import path from "node:path";
import { OUTSIDE_URL } from "NextPress/head/outsideUrl.mjs";
import type { StylesheetEntry } from "NextPress/head/stylesheetRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { HeadContext } from "NextPress/head/headEntries";
import type { PageRequestContext, TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import { withHttps, withoutQuery } from "NextPress/helpers/url";
import { authConfig } from "NextPress/authentication/config";
import { absoluteUrl, canvasStylesheetCss } from "./canvasStylesheetTransform";
import { publicUrl } from "NextPress/media/config";
import { contentKey, ensureStylesheetFile, importKey, stylesheetKey, type ConvertedCss } from "./builderStylesheetCache";
import { leadingImports, type CssImport } from "./cssImports";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { canvasVariablesCss } from "NextPress/theme-variables/themeVariables";

// One stylesheet of the canvas, changed for the canvas, for a <link> tag. A
// conditional one shows only when its name is on.
export interface CanvasStylesheet {
  name: string;
  url: string;
  conditional: boolean;
}

export interface BuilderStylesheets {
  stylesheets: CanvasStylesheet[];
  // The conditional stylesheets that are on for the first simulated context.
  on: string[];
  // The saved theme variables, set on the canvas box. Empty when none are saved.
  variablesCss: string;
}

// A slow outside service must not block the builder.
const DOWNLOAD_TIMEOUT_MS = 5000;

const warn = (name: string, message: string) => console.warn(`[nextpress] stylesheet "${name}": ${message}`);

export interface Source {
  css: string;
  file: string;
}

async function download(name: string, href: string): Promise<Source | undefined> {
  try {
    const response = await fetch(href, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (response.ok) return { css: await response.text(), file: href };
    warn(name, `the download of ${href} failed with status ${response.status}`);
  } catch (error) {
    warn(name, `the download of ${href} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return undefined;
}

// Undefined for a path that leaves public/.
function publicFile(pathname: string): string | undefined {
  const publicDir = path.join(process.cwd(), "public");
  const file = path.join(publicDir, pathname);
  return file.startsWith(publicDir + path.sep) ? file : undefined;
}

// The CSS text and the file it came from, or undefined with a warning.
export async function readSource(name: string, url: string): Promise<Source | undefined> {
  if (OUTSIDE_URL.test(url)) return download(name, withHttps(url));

  // The hash query busts the browser cache only.
  const pathname = withoutQuery(url);
  const file = nextpressRegistries.files.diskPath(pathname) ?? publicFile(pathname);
  if (!file) {
    warn(name, `${url} is not an addon file or a file under public/`);
    return undefined;
  }
  try {
    return { css: await readFile(file, "utf8"), file };
  } catch {
    warn(name, `${url} could not be read from ${file}`);
    return undefined;
  }
}

// An addon file, a file under public/, or else what the site serves a signed-out visitor.
export async function readImport(name: string, url: string): Promise<Source | undefined> {
  if (OUTSIDE_URL.test(url)) return download(name, url);
  const pathname = withoutQuery(url);
  if (nextpressRegistries.files.diskPath(pathname)) return readSource(name, url);
  const file = publicFile(pathname);
  const css = file && (await readFile(file, "utf8").catch(() => undefined));
  if (file && css !== undefined) return { css, file };
  try {
    return download(name, `${authConfig().baseUrl}${url}`);
  } catch (error) {
    warn(name, `${url} could not be downloaded: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

// One file of a stylesheet tree: the top-level stylesheet or a file it imports.
interface TreeFile {
  rootName: string;
  rootKey: string;
  url: string;
  // The URLs, without the query, from the top-level stylesheet down to this file.
  chain: string[];
  // The media conditions the file is imported under, outermost first.
  media: string[];
}

const withinMedia = (css: string, media: string[]) =>
  media.reduceRight((inner, condition) => `@media ${condition} { ${inner}\n}`, css);

// The canvas form of the file: an @import of the converted file of each import,
// then the converted rules.
async function convertedCss(source: Source, tree: TreeFile): Promise<ConvertedCss> {
  const { imports, rest } = leadingImports(source.css);
  const lines: string[] = [];
  let partial = false;
  // In parallel, two imports of one tree could each wait for the other's file.
  for (const cssImport of imports) {
    lines.push(cssImport.layerStatements);
    const line = await importLine(cssImport, tree);
    lines.push(line.css);
    partial ||= line.partial;
  }
  const css = canvasStylesheetCss(withinMedia(rest, tree.media), { name: tree.rootName, url: tree.url, file: source.file });
  return { css: [...lines, css].filter((part) => part !== "").join("\n"), partial };
}

// The @import line of the converted child, or "" for an import that is removed.
async function importLine(cssImport: CssImport, parent: TreeFile): Promise<ConvertedCss> {
  const url = absoluteUrl(cssImport.url, parent.url);
  if (parent.chain.includes(withoutQuery(url))) {
    warn(parent.rootName, `@import "${url}" is removed, because that file is already on the import chain`);
    return { css: "", partial: false };
  }
  const media = cssImport.media ? [...parent.media, cssImport.media] : parent.media;
  const tree: TreeFile = { ...parent, url, chain: [...parent.chain, withoutQuery(url)], media };
  const file = await ensureStylesheetFile(importKey(url, parent.rootKey, media), async () => {
    const source = await readImport(parent.rootName, url);
    return source && convertedCss(source, tree);
  });
  if (!file) return { css: "", partial: true };
  const line = [`@import "${file.url}"`, cssImport.layer, cssImport.supports].filter(Boolean).join(" ");
  return { css: `${line};`, partial: file.partial };
}

// A hit reads and downloads nothing.
async function changed({ name, url, conditional, hash }: StylesheetEntry): Promise<CanvasStylesheet | undefined> {
  const key = stylesheetKey(url, hash);
  const file = await ensureStylesheetFile(key, async () => {
    const source = await readSource(name, url);
    return source && convertedCss(source, { rootName: name, rootKey: key, url, chain: [withoutQuery(url)], media: [] });
  });
  return file ? { name, url: file.url, conditional } : undefined;
}

// The layout's CSS as loadLayout gives it: a stored file or compiled text.
export type LayoutStylesheet = { path: string } | { content: string };

const LAYOUT_NAME = "layout";

// Compiled CSS has no URL, so relative URLs in it resolve from the site root.
const LAYOUT_CONTENT_URL = "/layout.css";

async function changedLayout(layout: LayoutStylesheet): Promise<CanvasStylesheet | undefined> {
  try {
    if ("path" in layout) {
      return await changed({ name: LAYOUT_NAME, url: publicUrl(layout.path), conditional: false, hash: "" });
    }
    const key = contentKey(layout.content);
    const file = await ensureStylesheetFile(key, async () =>
      convertedCss(
        { css: layout.content, file: LAYOUT_CONTENT_URL },
        { rootName: LAYOUT_NAME, rootKey: key, url: LAYOUT_CONTENT_URL, chain: [LAYOUT_CONTENT_URL], media: [] }
      )
    );
    return file ? { name: LAYOUT_NAME, url: file.url, conditional: false } : undefined;
  } catch (error) {
    warn(LAYOUT_NAME, error instanceof Error ? error.message : String(error));
    return undefined;
  }
}

async function changedAll(stylesheets: StylesheetEntry[]): Promise<CanvasStylesheet[]> {
  const results = await Promise.all(stylesheets.map(changed));
  return results.filter((result): result is CanvasStylesheet => result !== undefined);
}

// Every client stylesheet of the edited page's page type in the order of the
// public page, also each conditional one that is off, then the required and the
// own stylesheets of each addon element, which the builder can add anywhere,
// then the layout's, as on the public page.
export async function canvasStylesheets(
  context: PageRequestContext,
  layout?: LayoutStylesheet
): Promise<BuilderStylesheets> {
  // The page type does not change after the builder loads.
  const client = await changedAll(nextpressRegistries.stylesheets.listStylesheets("client", context.page.pageType));
  // A required stylesheet has no registry name, so its name is the URL without the query.
  const required = await changedAll(
    nextpressRegistries.elements
      .requiredStylesheets()
      .map(({ url, hash }) => ({ name: withoutQuery(url), url, conditional: false, hash }))
  );
  const elements = await changedAll(
    nextpressRegistries.elements
      .values()
      .flatMap((element) =>
        element.stylesheet
          ? [{ name: element.id, url: element.stylesheet, conditional: false, hash: element.stylesheetHash ?? "" }]
          : []
      )
  );
  const layoutSheet = layout && (await changedLayout(layout));
  return {
    stylesheets: [...client, ...required, ...elements, ...(layoutSheet ? [layoutSheet] : [])],
    on: await conditionalStylesheetsOnPage(context),
    variablesCss: canvasVariablesCss(await getSiteOption(SiteOptionKeys.ThemeVariablesCss, "")),
  };
}

async function conditionalNamesOn(pageType: string | undefined, context: HeadContext["client"]): Promise<string[]> {
  const registry = nextpressRegistries.stylesheets;
  const conditional = new Set(
    registry.listStylesheets("client", pageType).flatMap((entry) => (entry.conditional ? [entry.name] : []))
  );
  return (await registry.getStylesheets("client", context)).flatMap((sheet) =>
    conditional.has(sheet.name) ? [sheet.name] : []
  );
}

// The names of the conditional client stylesheets that are on for the page request.
export function conditionalStylesheetsOnPage(context: PageRequestContext): Promise<string[]> {
  return conditionalNamesOn(context.page.pageType, context);
}

// An archive has no page, so only the stylesheets that no page type owns count.
export function conditionalStylesheetsOnArchive(context: TaxonomyRequestContext): Promise<string[]> {
  return conditionalNamesOn(undefined, context);
}
