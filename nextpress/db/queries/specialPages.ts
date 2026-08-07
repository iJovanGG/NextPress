import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { pages } from "../schema/pages";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { escapeLike } from "./slug";

const OPTIONS_PER_PAGE = 15;

export interface SpecialPageOption {
  // The page id.
  value: string;
  label: string;
}

function pageOption(found: { id: number; title: string; slug: string }): SpecialPageOption {
  return { value: String(found.id), label: found.title || found.slug };
}

// The id of the page holding the type, if one does.
export async function findSpecialTypeHolderId(
  name: string,
  executor: DbExecutor = db
): Promise<number | undefined> {
  const [holder] = await executor
    .select({ id: pages.id })
    .from(pages)
    .where(eq(pages.specialType, name))
    .limit(1);
  return holder?.id;
}

export async function setPageSpecialType(
  pageId: number,
  name: string | null,
  executor: DbExecutor = db
): Promise<void> {
  await executor.update(pages).set({ specialType: name }).where(eq(pages.id, pageId));
}

// One page of the pages a type can go to: published core pages with no type,
// and the holder of this type. `search` matches the title or the slug.
export async function listSpecialPageOptions(
  name: string,
  query: { search?: string; page: number },
  executor: DbExecutor = db
): Promise<{ options: SpecialPageOption[]; hasMore: boolean }> {
  const escaped = query.search?.trim() ? escapeLike(query.search.trim()) : undefined;
  const offered = or(
    eq(pages.specialType, name),
    and(
      eq(pages.pageType, CORE_PAGE_TYPE),
      eq(pages.status, "published"),
      isNull(pages.specialType)
    )
  );

  const found = await executor
    .select({ id: pages.id, title: pages.title, slug: pages.slug })
    .from(pages)
    .where(
      escaped === undefined
        ? offered
        : and(offered, or(ilike(pages.title, `%${escaped}%`), ilike(pages.slug, `%${escaped}%`)))
    )
    .orderBy(asc(pages.title), asc(pages.id))
    .limit(OPTIONS_PER_PAGE + 1)
    .offset((query.page - 1) * OPTIONS_PER_PAGE);

  return {
    options: found.slice(0, OPTIONS_PER_PAGE).map(pageOption),
    hasMore: found.length > OPTIONS_PER_PAGE,
  };
}

// The page that holds each of `names`, as the option the screen starts with.
export async function listSpecialPageHolders(
  names: string[],
  executor: DbExecutor = db
): Promise<{ specialType: string; option: SpecialPageOption }[]> {
  if (names.length === 0) return [];

  const held = await executor
    .select({ id: pages.id, title: pages.title, slug: pages.slug, specialType: pages.specialType })
    .from(pages)
    .where(inArray(pages.specialType, names));

  return held.flatMap((page) =>
    page.specialType === null ? [] : [{ specialType: page.specialType, option: pageOption(page) }]
  );
}
