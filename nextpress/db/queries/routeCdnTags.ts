import { sql } from "drizzle-orm";
import { db } from "../client";
import { escapeLike } from "./slug";
import { routeCdnTags } from "../schema/routeCdnTags";

// Replaces the tags of the path.
export async function saveRouteCdnTags(urlPath: string, tags: string[]): Promise<void> {
  await db
    .insert(routeCdnTags)
    .values({ urlPath, tags })
    .onConflictDoUpdate({ target: routeCdnTags.urlPath, set: { tags } });
}

// Changes the tags of an existing row only. False when the path has no row.
export async function updateRouteCdnTags(urlPath: string, tags: string[]): Promise<boolean> {
  const updated = await db
    .update(routeCdnTags)
    .set({ tags })
    .where(sql`${routeCdnTags.urlPath} = ${urlPath}`)
    .returning({ urlPath: routeCdnTags.urlPath });
  return updated.length > 0;
}

// Undefined when the path has no row.
export async function getRouteCdnTags(urlPath: string): Promise<string[] | undefined> {
  const found = await db
    .select({ tags: routeCdnTags.tags })
    .from(routeCdnTags)
    .where(sql`${routeCdnTags.urlPath} = ${urlPath}`)
    .limit(1);
  return found[0]?.tags;
}

// The path and every path below it: the pages and terms under a term's url.
export async function deleteRouteCdnTree(urlPath: string): Promise<void> {
  await db
    .delete(routeCdnTags)
    .where(sql`${routeCdnTags.urlPath} = ${urlPath} or ${routeCdnTags.urlPath} like ${`${escapeLike(urlPath)}/%`}`);
}

// `@>` is the operator the GIN index serves; `= any(tags)` would scan the table.
export async function deleteRouteCdnTag(tag: string): Promise<string[]> {
  const deleted = await db
    .delete(routeCdnTags)
    .where(sql`${routeCdnTags.tags} @> ARRAY[${tag}]::text[]`)
    .returning({ urlPath: routeCdnTags.urlPath });
  return deleted.map((found) => found.urlPath);
}

export async function deleteAllRouteCdnTags(): Promise<void> {
  await db.execute(sql`truncate table route_cdn_tags`);
}
