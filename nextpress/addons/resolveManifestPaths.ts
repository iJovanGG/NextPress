import { readFileSync } from "node:fs";
import path from "node:path";
import type { AddonFile, AddonType } from "NextPress/addons/types";
import type { AddonManifest } from "NextPress/addons/manifest";
import type { RequiredStylesheet } from "NextPress/registries/types/elements";
import { fileWithin } from "NextPress/addons/managers/diskManager";
import { parseOptionsSource } from "NextPress/page-builder/element-settings/settingsTypes";
import { THEME_PART_NAMES } from "NextPress/registries/types/themes";
import { OUTSIDE_URL } from "NextPress/head/outsideUrl.mjs";
import { withoutQuery } from "NextPress/helpers/url";
import { withVersion } from "NextPress/head/stylesheetVersion";
import { contentHash } from "NextPress/helpers/hash";

const FILE_PREFIX = "file:";

export interface ResolvedManifest {
  manifest: AddonManifest;
  // The browser files, for the /plugin and /theme routes.
  files: AddonFile[];
  // Paths that leave the addon folder or name no file.
  problems: string[];
}

type Rewrite = (value: string) => string;

// Rewrites the named string fields; anything else is left as declared.
function rewrite<T>(entry: T, fields: Record<string, Rewrite>): T {
  if (!entry || typeof entry !== "object") return entry;

  const out = { ...entry } as Record<string, unknown>;
  for (const [field, fn] of Object.entries(fields)) {
    if (typeof out[field] === "string") out[field] = fn(out[field] as string);
  }
  return out as T;
}

// Every manifest path made full once, at activation: a browser file becomes its
// URL, a server file its absolute path. A bad path stays as declared and is
// reported, so the activation is refused.
export function resolveManifestPaths(
  type: AddonType,
  name: string,
  dir: string,
  manifest: AddonManifest
): ResolvedManifest {
  const files = new Map<string, AddonFile>();
  const problems: string[] = [];

  const diskPath = (file: string): string | undefined => {
    const resolved = fileWithin(dir, file);
    if (!resolved) problems.push(`"${file}" is not a file in the addon folder`);
    return resolved;
  };

  const server: Rewrite = (file) => diskPath(file) ?? file;

  const browser: Rewrite = (file) => {
    const resolved = diskPath(file);
    if (!resolved) return file;

    const url = `/${type}/${name}/${path.relative(dir, resolved).split(path.sep).join("/")}`;
    if (!files.has(url)) files.set(url, { url, diskPath: resolved });
    return url;
  };

  // A new URL when the file or a file it references changes, so the browser drops its cached copy.
  // No hash when one of them is missing; that path is already a problem.
  const hashed = (file: string, references: string[] = []): { url: string; hash?: string } => {
    const url = browser(file);
    const urls = [url, ...references.map(browser)];
    const diskPaths = urls.map((browserUrl) => files.get(browserUrl)?.diskPath);
    if (diskPaths.some((diskPath) => diskPath === undefined)) return { url };

    const hash = contentHash(diskPaths.map((diskPath) => readFileSync(diskPath!)));
    return { url: withVersion(url, hash), hash };
  };

  const versioned = (file: string): { stylesheet: string; stylesheetHash?: string } => {
    const { url, hash } = hashed(file);
    return hash ? { stylesheet: url, stylesheetHash: hash } : { stylesheet: url };
  };

  // "file:<path>;function:<export>". A malformed one is its registry's to report.
  const source: Rewrite = (value) => {
    const parsed = parseOptionsSource(value);
    return parsed ? `${FILE_PREFIX}${server(parsed.file)};function:${parsed.functionName}` : value;
  };

  // A "file:<path>" value, or the text itself.
  const content: Rewrite = (value) =>
    value.startsWith(FILE_PREFIX) ? FILE_PREFIX + server(value.slice(FILE_PREFIX.length).trim()) : value;

  // A select's options may name a loader instead of listing them.
  const settingsOf = <T>(fields: T[] | undefined): T[] | undefined =>
    fields?.map((field) =>
      (field as { type?: unknown })?.type === "select" ? rewrite(field, { options: source }) : field
    );

  // Also records the versioned URL and the stylesheet on the bundle's file, so
  // one lookup by the bundle gives all three.
  const bundle = <T>(entry: T, extra: Record<string, Rewrite> = {}): T => {
    const rewritten = rewrite(entry, {
      clientRenderFile: (file) => hashed(file).url,
      serverRenderFile: server,
      ...extra,
    }) as T & { clientRenderFile?: unknown; stylesheet?: unknown };
    const out =
      typeof rewritten?.stylesheet === "string" ? { ...rewritten, ...versioned(rewritten.stylesheet) } : rewritten;

    const file = typeof out?.clientRenderFile === "string" ? files.get(withoutQuery(out.clientRenderFile)) : undefined;
    if (file && out.clientRenderFile !== file.url) file.src = out.clientRenderFile as string;
    if (file && typeof out.stylesheet === "string" && files.has(withoutQuery(out.stylesheet))) {
      file.stylesheet = out.stylesheet;
    }
    return out;
  };

  const required = (entry: unknown): unknown => {
    const declared = entry as RequiredStylesheet;
    if (typeof declared?.url !== "string") return entry;
    if (OUTSIDE_URL.test(declared.url)) return { url: declared.url };

    const references = (declared.files ?? []).filter((file) => typeof file === "string");
    return hashed(declared.url, references);
  };

  const element = <T extends { settings?: unknown[]; requiredStylesheets?: unknown[] }>(entry: T): T => {
    const out = bundle(entry, { loadData: source });
    if (!out || typeof out !== "object") return out;

    const settings = Array.isArray(out.settings) ? { settings: settingsOf(out.settings) } : {};
    const requiredStylesheets = Array.isArray(out.requiredStylesheets)
      ? { requiredStylesheets: out.requiredStylesheets.map(required) }
      : {};
    return { ...out, ...settings, ...requiredStylesheets };
  };

  const resolved: AddonManifest = {
    ...manifest,
    pageElements: manifest.pageElements?.map(element),
    clientComponents: manifest.clientComponents?.map((entry) => bundle(entry)),
    adminMenuPages: manifest.adminMenuPages?.map((entry) => bundle(entry)),
    adminMenuSubPages: manifest.adminMenuSubPages?.map((entry) => bundle(entry)),
    apiRoutes: manifest.apiRoutes?.map((entry) => rewrite(entry, { handler: source })),
    serverActions: manifest.serverActions?.map((entry) => rewrite(entry, { handler: source })),
    functionalMenuItems: manifest.functionalMenuItems?.map((entry) =>
      rewrite(entry, { function: source })
    ),
    stylesheets: manifest.stylesheets?.map((entry) => {
      const out = rewrite(entry, { url: (url) => (OUTSIDE_URL.test(url) ? url : browser(url)), process: source });
      return Array.isArray(out?.files)
        ? { ...out, files: out.files.map((file) => (typeof file === "string" ? browser(file) : file)) }
        : out;
    }),
    metaTags: manifest.metaTags?.map((entry) => rewrite(entry, { process: source })),
    topbarItems: manifest.topbarItems?.map((entry) => rewrite(entry, { process: source })),
    pageTypes: manifest.pageTypes?.map((entry) => ({
      ...entry,
      ...(entry?.layout && { layout: rewrite(entry.layout, { content: server, styles: server }) }),
      ...(entry?.pageTemplate && { pageTemplate: rewrite(entry.pageTemplate, { content: server, styles: server }) }),
    })),
    taxonomies: manifest.taxonomies?.map((entry) => ({
      ...entry,
      ...(entry?.archiveLayout && { archiveLayout: rewrite(entry.archiveLayout, { content: server, styles: server }) }),
    })),
    layoutDefaults: manifest.layoutDefaults?.map((entry) => rewrite(entry, { content: server, styles: server })),
    archiveLayoutDefaults: manifest.archiveLayoutDefaults?.map((entry) =>
      rewrite(entry, { content: server, styles: server })
    ),
    specialPageDefaults: manifest.specialPageDefaults?.map((entry) =>
      rewrite(entry, { content: server, styles: server })
    ),
    pageOptions: settingsOf(manifest.pageOptions),
    termOptions: settingsOf(manifest.termOptions),
    taxonomyOptions: settingsOf(manifest.taxonomyOptions),
    specialPages: manifest.specialPages?.map((entry) =>
      entry?.defaultContent
        ? { ...entry, defaultContent: rewrite(entry.defaultContent, { content: server, styles: server }) }
        : entry
    ),
    mailTemplates: manifest.mailTemplates?.map((entry) =>
      entry?.defaultContent
        ? { ...entry, defaultContent: rewrite(entry.defaultContent, { html: content, text: content }) }
        : entry
    ),
  };

  for (const part of THEME_PART_NAMES) {
    if (manifest[part]) resolved[part] = bundle(manifest[part], { loadData: source });
  }
  if (typeof manifest.screenshot === "string") resolved.screenshot = server(manifest.screenshot);

  // Absent keys stay absent rather than becoming undefined.
  for (const key of Object.keys(resolved) as (keyof AddonManifest)[]) {
    if (resolved[key] === undefined) delete resolved[key];
  }

  return { manifest: resolved, files: [...files.values()], problems };
}
