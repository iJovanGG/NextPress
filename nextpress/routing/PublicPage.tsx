import type { Metadata } from "next";
import type { RenderContext } from "NextPress/page-builder/PageRenderer";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { publicUrl } from "NextPress/media/config";
import { pageOptionsFor } from "NextPress/page-types/pageOptionValues";
import { pageMetadata } from "NextPress/head/pageMetadata";
import { PAGE_STYLESHEET_OPTION } from "NextPress/registries/types/pageTypes";
import { NO_CDN_CACHE_OPTION } from "NextPress/page-types/commonPageOptions";
import type { RequestPage } from "NextPress/request-store/requestStore";
import type { PageEntry } from "NextPress/db/queries/pages";
import {
  registeredSpecialType,
  registeredStaticRoute,
} from "NextPress/special-pages/specialPageProtection";
import { getSiteSettings } from "NextPress/head/siteSettings";
import { composePage } from "NextPress/templates/composePage";
import RenderedPage, { pageRequestFields } from "./RenderedPage";

// `path` is where the request was served. A special type with a fixed URL wins
// over it, so the home page is "/" also when it is reached by its slug.
export async function publicPageMetadata(page: PageEntry, path: string): Promise<Metadata> {
  const specialType = registeredSpecialType(page);

  return pageMetadata({
    page,
    options: pageOptionsFor(page.pageType, page.meta),
    path: registeredStaticRoute(page) ?? path,
    site: await getSiteSettings(),
    isHome: specialType === "home",
    forceNoIndex:
      specialType !== undefined && nextpressRegistries.specialPages.isNoIndex(specialType),
  });
}

function requestPageOf(page: PageEntry): Omit<RequestPage, "templateName"> {
  const specialType = registeredSpecialType(page);

  return {
    id: page.id,
    title: page.title,
    slug: page.slug,
    authorId: page.authorId,
    pageType: page.pageType,
    status: page.status,
    createdAt: page.createdAt,
    ...(specialType !== undefined && { specialType }),
    options: pageOptionsFor(page.pageType, page.meta),
  };
}

export default function PublicPage({
  page,
  path,
  params,
  searchParams,
}: {
  page: PageEntry;
  path: string;
  params: RenderContext["params"];
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const stylesheet = page.meta[PAGE_STYLESHEET_OPTION];
  const pageStylesheet = typeof stylesheet === "string" && (
    <link rel="stylesheet" href={publicUrl(stylesheet)} precedence="nextpress-page" />
  );

  return (
    <RenderedPage
      page={{ compose: () => composePage(page), pageStylesheet }}
      requestFields={pageRequestFields(requestPageOf(page))}
      path={path}
      params={params}
      searchParams={searchParams}
      noCdnCache={page.meta[NO_CDN_CACHE_OPTION] === true}
    />
  );
}
