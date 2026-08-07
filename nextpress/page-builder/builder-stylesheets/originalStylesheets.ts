import { withoutQuery } from "NextPress/helpers/url";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { absoluteUrl } from "./canvasStylesheetTransform";
import { readImport, readSource, type Source } from "./canvasStylesheets";
import { leadingImports } from "./cssImports";

// A stylesheet as the public page loads it: the text of the author, before the conversion for the canvas.
export interface OriginalStylesheet {
  name: string;
  css: string;
}

// The CSS of the file with each @import replaced by the text of the imported file, under the
// media query of the import. The layers of an import are not kept.
async function withImports(name: string, source: Source, url: string, chain: string[]): Promise<string> {
  const { imports, rest } = leadingImports(source.css);
  const parts: string[] = [];
  for (const cssImport of imports) {
    const childUrl = absoluteUrl(cssImport.url, url);
    if (chain.includes(withoutQuery(childUrl))) continue;
    const child = await readImport(name, childUrl);
    if (!child) continue;
    const css = await withImports(name, child, childUrl, [...chain, withoutQuery(childUrl)]);
    parts.push(cssImport.media ? `@media ${cssImport.media} {\n${css}\n}` : css);
  }
  return [...parts, rest].join("\n");
}

// Every client stylesheet of the page type, then the required stylesheets, then the stylesheet of
// each addon element, in the order of the public page.
export async function originalStylesheets(pageType: string): Promise<OriginalStylesheet[]> {
  const registered = nextpressRegistries.stylesheets.listStylesheets("client", pageType).map(({ name, url }) => ({ name, url }));
  const required = nextpressRegistries.elements.requiredStylesheets().map(({ url }) => ({ name: withoutQuery(url), url }));
  const ofElements = nextpressRegistries.elements
    .values()
    .flatMap((element) => (element.stylesheet ? [{ name: element.id, url: element.stylesheet }] : []));

  const sheets = await Promise.all(
    [...registered, ...required, ...ofElements].map(async ({ name, url }) => {
      const source = await readSource(name, url);
      return source ? { name, css: await withImports(name, source, url, [withoutQuery(url)]) } : undefined;
    })
  );
  return sheets.filter((sheet): sheet is OriginalStylesheet => sheet !== undefined);
}
