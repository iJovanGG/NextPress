import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { resolveRoute } from "NextPress/routing/resolveRoute";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { PageEntry } from "NextPress/db/queries/pages";
import ArchivePage from "NextPress/routing/ArchivePage";
import { archiveMetadata } from "NextPress/routing/archiveMetadata";
import PublicPage, { publicPageMetadata } from "NextPress/routing/PublicPage";

// The public page route. One catch-all serves every CMS page: the URL segments
// are walked down the routes table to the page they name, so adding a page
// needs no new file. A real route file always wins over this one, which is what
// keeps /cpanel and /plugin reachable.

// Keyed by the path, not the segment array: cache compares arguments by
// identity, and metadata and the page each receive their own params.
const routeForPath = cache((path: string) => resolveRoute(path.slice(1).split("/")));

const pathOf = (segments: string[]) => `/${segments.join("/")}`;

// A draft, or a page whose type is undeclared (its addon is inactive), is a 404.
function isServed(page: PageEntry): boolean {
  return page.status === "published" && nextpressRegistries.pageTypes.get(page.pageType) !== undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const path = pathOf(slug);
  const route = await routeForPath(path);

  if (route?.kind === "archive") return archiveMetadata(route.archive, path);
  if (route?.kind !== "page" || !isServed(route.page)) return {};

  return publicPageMetadata(route.page, path);
}

export default async function CmsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const path = pathOf(slug);
  const route = await routeForPath(path);

  if (route?.kind === "archive") {
    return <ArchivePage archive={route.archive} path={path} params={{ slug }} searchParams={await searchParams} />;
  }

  // Undeclared is missing: the addon defining this type is inactive, and its
  // pages go with it. The record survives, so reactivating brings them back.
  if (route?.kind !== "page" || !isServed(route.page)) notFound();

  return <PublicPage page={route.page} path={path} params={{ slug }} searchParams={await searchParams} />;
}
