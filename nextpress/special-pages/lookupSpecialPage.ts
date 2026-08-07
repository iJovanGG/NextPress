import { cache } from "react";
import type { PageEntry } from "NextPress/db/queries/pages";
import { cachedPublishedPageBySpecialType } from "NextPress/page-content/cachedPages";
import { findPageRoute } from "NextPress/db/queries/routes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { SpecialPageDefault } from "./loadSpecialPageDefault";
import { specialPageDefault } from "./specialPageDefault";

const publishedHolder = cache(cachedPublishedPageBySpecialType);

// One function for each thing a special type can show.
export interface SpecialPageViews<Result> {
  page: (page: PageEntry) => Result;
  defaultContent: (defaultContent: SpecialPageDefault) => Result;
}

// Null for a name that is not registered, without a query.
export async function getSpecialPage(name: string): Promise<PageEntry | null> {
  if (!nextpressRegistries.specialPages.get(name)) return null;
  return (await publishedHolder(name)) ?? null;
}

export async function getSpecialPageRoute(name: string): Promise<string | null> {
  if (!nextpressRegistries.specialPages.get(name)) return null;

  const page = await publishedHolder(name);
  if (!page) return null;

  const route = await findPageRoute(page.pageType, page.id);
  return route ? `/${route.urlPath}` : null;
}

// What the type shows: the published page that holds it, else its declared
// default content. Null when it shows neither.
export async function lookupSpecialPage<Result>(
  name: string,
  views: SpecialPageViews<Result>
): Promise<Result | null> {
  if (!nextpressRegistries.specialPages.get(name)) return null;

  const page = await publishedHolder(name);
  if (page) return views.page(page);

  const defaultContent = specialPageDefault(name);
  return defaultContent ? views.defaultContent(defaultContent) : null;
}
