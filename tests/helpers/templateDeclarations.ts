import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_KEY, addonKey, type ActivatedAddon } from "NextPress/addons/types";
import { CORE_DIR, testAddon } from "./testAddon";

// The default files of one template. A relative path resolves against the addon folder.
export interface TemplateFilePaths {
  contentPath?: string;
  stylesPath?: string;
}

// Declares the templates of one page type through the page type registry, as an
// addon's manifest does. Declaring the layout and the page template of one type
// in two calls keeps both.
const declared = new Map<string, { layout?: TemplateFilePaths; pageTemplate?: TemplateFilePaths }>();

function register(source: string, pageType: string): void {
  const defaults = declared.get(`${source}:${pageType}`) ?? {};
  const { layout, pageTemplate } = defaults;

  const manifest = {
    pageTypes: [
      {
        name: pageType,
        layout: { content: layout?.contentPath, styles: layout?.stylesPath },
        ...(pageTemplate && { pageTemplate: { content: pageTemplate.contentPath, styles: pageTemplate.stylesPath } }),
      },
    ],
  };

  const addon: ActivatedAddon =
    source === "core"
      ? { key: CORE_KEY, name: CORE_KEY, type: "core", dir: CORE_DIR, manifest: { name: CORE_KEY, ...manifest } }
      : testAddon(source, manifest);
  nextpressRegistries.pageTypes.register(addon);
}

export function declareLayout(source: string, pageType: string, defaults: TemplateFilePaths): void {
  const key = `${source}:${pageType}`;
  declared.set(key, { ...declared.get(key), layout: defaults });
  register(source, pageType);
}

export function declarePageTemplate(source: string, pageType: string, defaults: TemplateFilePaths): void {
  const key = `${source}:${pageType}`;
  declared.set(key, { ...declared.get(key), pageTemplate: defaults });
  register(source, pageType);
}

export function undeclareTemplates(source: string): void {
  for (const key of [...declared.keys()]) if (key.startsWith(`${source}:`)) declared.delete(key);
  nextpressRegistries.pageTypes.unregisterAddon(source === "core" ? CORE_KEY : addonKey("plugin", source));
}
