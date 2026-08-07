import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { pageTerms } from "../schema/pageTerms";
import { terms } from "../schema/terms";
import type { RegisteredTaxonomy } from "NextPress/registries/types/taxonomies";
import { termOptions, type TermOption } from "./terms";

export interface PageTermRef {
  id: number;
  taxonomy: string;
}

// Every term of the page, of any taxonomy, registered or not.
export async function listPageTerms(
  pageId: number,
  executor: DbExecutor = db
): Promise<PageTermRef[]> {
  return executor
    .select({ id: terms.id, taxonomy: terms.taxonomy })
    .from(pageTerms)
    .innerJoin(terms, eq(terms.id, pageTerms.termId))
    .where(eq(pageTerms.pageId, pageId));
}

// The page's terms of the given taxonomies, keyed by taxonomy name.
export async function listPageTermOptions(
  pageId: number,
  taxonomies: Pick<RegisteredTaxonomy, "name" | "slug">[]
): Promise<Record<string, TermOption[]>> {
  if (taxonomies.length === 0) return {};

  const rows = await db
    .select({ id: terms.id, taxonomy: terms.taxonomy, title: terms.title, slug: terms.slug })
    .from(pageTerms)
    .innerJoin(terms, eq(terms.id, pageTerms.termId))
    .where(
      and(
        eq(pageTerms.pageId, pageId),
        inArray(terms.taxonomy, taxonomies.map((taxonomy) => taxonomy.name))
      )
    )
    .orderBy(asc(terms.treePath));

  return Object.fromEntries(
    await Promise.all(
      taxonomies.map(async (taxonomy) => [
        taxonomy.name,
        await termOptions(
          taxonomy,
          rows.filter((row) => row.taxonomy === taxonomy.name).map((row) => ({ ...row, depth: 0 }))
        ),
      ])
    )
  );
}

// The ids of `ids` that are terms of the taxonomy.
export async function termIdsOfTaxonomy(
  taxonomyName: string,
  ids: number[],
  executor: DbExecutor = db
): Promise<number[]> {
  if (ids.length === 0) return [];

  const rows = await executor
    .select({ id: terms.id })
    .from(terms)
    .where(and(eq(terms.taxonomy, taxonomyName), inArray(terms.id, ids)));
  return rows.map((row) => row.id);
}

// The ids of the page's terms in one taxonomy.
async function termIdsOfPage(
  pageId: number,
  taxonomyName: string,
  executor: DbExecutor
): Promise<number[]> {
  const found = await executor
    .select({ id: terms.id })
    .from(pageTerms)
    .innerJoin(terms, eq(terms.id, pageTerms.termId))
    .where(and(eq(pageTerms.pageId, pageId), eq(terms.taxonomy, taxonomyName)));
  return found.map((term) => term.id);
}

// Each new row goes last in its term's list: the term's largest value plus one.
export async function addPageTerms(
  pageId: number,
  termIds: number[],
  executor: DbExecutor = db
): Promise<void> {
  if (termIds.length === 0) return;

  const largestPlusOne = (termId: number) =>
    sql`coalesce((select max(${pageTerms.sortOrder}) from ${pageTerms} where ${pageTerms.termId} = ${termId}), 0) + 1`;

  await executor
    .insert(pageTerms)
    .values(termIds.map((termId) => ({ pageId, termId, sortOrder: largestPlusOne(termId) })))
    .onConflictDoNothing();
}

// The page's terms of one taxonomy become `termIds`; other taxonomies' stay.
export async function replacePageTerms(
  pageId: number,
  taxonomyName: string,
  termIds: number[],
  executor: DbExecutor = db
): Promise<void> {
  const current = await termIdsOfPage(pageId, taxonomyName, executor);
  const removed = current.filter((id) => !termIds.includes(id));
  const added = termIds.filter((id) => !current.includes(id));

  if (removed.length > 0) {
    await executor
      .delete(pageTerms)
      .where(and(eq(pageTerms.pageId, pageId), inArray(pageTerms.termId, removed)));
  }
  await addPageTerms(pageId, added, executor);
}
