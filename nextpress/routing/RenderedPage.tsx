import type { ReactNode } from "react";
import { after } from "next/server";
import PageRenderer, { type RenderContext } from "NextPress/page-builder/PageRenderer";
import type { ComposedPage } from "NextPress/templates/composePage";
import {
  runWithRequest,
  type RequestPage,
  type TaxonomyRequestFields,
} from "NextPress/request-store/requestStore";
import { currentRequestUser } from "NextPress/request-store/requestUser";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { MetaTags, StylesheetLinks } from "NextPress/head/HeadTags";
import CpanelBar from "NextPress/cpanel-bar/CpanelBar";
import LayoutStylesheet from "NextPress/templates/LayoutStylesheet";
import { RegistryStylesheetScope } from "NextPress/head/RegistryStylesheetScope";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import EntranceObserver from "NextPress/page-builder/EntranceObserver";
import ParallaxObserver from "NextPress/page-builder/ParallaxObserver";
import { headers } from "next/headers";
import { cdnTag, recordRouteTags } from "NextPress/cdn/cdnTags";
import { CDN_TAGGED_HEADER } from "NextPress/cdn/cacheTags";

// What a render needs on top of the composed tree.
export interface PageToRender {
  compose: () => Promise<ComposedPage>;
  // The page's own CSS, after the layout's.
  pageStylesheet: ReactNode;
}

// The page route's request fields: the page, plus the name of the layout that renders it.
export function pageRequestFields(requestPage: Omit<RequestPage, "templateName">) {
  return (templateName: string | undefined) => ({
    page: { ...requestPage, ...(templateName !== undefined && { templateName }) },
  });
}

// Drops undefined values so a loadData sees an absent key rather than one
// holding undefined.
function cleanSearchParams(
  raw: Record<string, string | string[] | undefined>
): Record<string, string | string[]> {
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, string | string[]] => entry[1] !== undefined
    )
  );
}

export default async function RenderedPage({
  page,
  requestFields,
  path,
  params,
  searchParams,
  noCdnCache = false,
}: {
  page: PageToRender;
  // With no stored tags, the proxy does not let Cloudflare cache the path.
  noCdnCache?: boolean;
  // The base path of the request, without the query string: the key of its CDN tags.
  path: string;
  // What the caller adds to the base request context. The layout name comes from the composed tree.
  requestFields: (templateName: string | undefined) => { page: RequestPage } | TaxonomyRequestFields;
  params: RenderContext["params"];
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const renderer = new PageRenderer();
  // Read before the render: it tells whether the path had stored tags when the request began.
  const hadStoredTags = (await headers()).get(CDN_TAGGED_HEADER) === "1";
  const composed = await page.compose();
  const query = cleanSearchParams(searchParams);

  const fields = requestFields(composed.templateName);
  const context = {
    requestId: crypto.randomUUID(),
    user: await currentRequestUser(),
    data: {},
    cdnTags: new Set<string>(),
    ...fields,
  };

  if ("page" in fields) {
    context.cdnTags.add(cdnTag("pageType", fields.page.pageType));
    if (fields.page.templateName !== undefined) context.cdnTags.add(cdnTag("layout", fields.page.templateName));
  } else {
    // Also the taxonomy name: the first archive layout of a taxonomy replaces the core one.
    context.cdnTags.add(cdnTag("archiveLayout", composed.templateName ?? fields.taxonomyName));
    context.cdnTags.add(cdnTag("archiveLayout", fields.taxonomyName));
    const archivedTypes = nextpressRegistries.taxonomies.getRoutable(fields.taxonomyName)?.pageTypes ?? [];
    for (const pageType of archivedTypes) {
      context.cdnTags.add(cdnTag("pageList", pageType));
    }
  }

  const [headStylesheets, metaTags, variablesCss] = await Promise.all([
    nextpressRegistries.stylesheets.getStylesheets("client", context),
    nextpressRegistries.metaTags.getMetaTags("client", context),
    getSiteOption(SiteOptionKeys.ThemeVariablesCss, ""),
  ]);

  const body = await runWithRequest(context, () =>
    renderer.renderPage(composed.tree, {
      params,
      searchParams: query,
    })
  );

  // A signed-in render can differ from the anonymous one, so it records nothing.
  // The callback runs after the response, so it sees the tags of the whole render.
  if (context.user === undefined && !noCdnCache) after(() => recordRouteTags(path, [...context.cdnTags], hadStoredTags));

  return (
    <div className="flex flex-1 flex-col">
      <CpanelBar context={context} />
      <MetaTags tags={metaTags} />
      {/* Before the element stylesheets, so its precedence group comes first. */}
      <StylesheetLinks stylesheets={headStylesheets} location="client" />
      <RegistryStylesheetScope location="client" />
      {renderer.stylesheets(composed.elements)}
      <LayoutStylesheet stylesheet={composed.layoutStylesheet} />
      {/* After the layout stylesheet, so its precedence group comes later. */}
      {page.pageStylesheet}
      {/* A style tag stays in the body, so it comes after every stylesheet that React moves into <head>. */}
      {variablesCss && <style>{variablesCss}</style>}
      <EntranceObserver />
      <ParallaxObserver />
      {body}
    </div>
  );
}
