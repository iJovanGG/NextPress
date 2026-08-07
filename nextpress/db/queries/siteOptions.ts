import { inArray, eq, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { siteOptions, type SiteOption } from "../schema/siteOptions";

export interface SiteOptionPair {
  key: string;
  value: unknown;
}

export interface StoredSiteOption {
  key: string;
  value: unknown;
}

function toStoredSiteOption(row: SiteOption): StoredSiteOption {
  return { key: row.key, value: row.value };
}

export async function findSiteOption(
  key: string
): Promise<StoredSiteOption | undefined> {
  const [row] = await db
    .select()
    .from(siteOptions)
    .where(eq(siteOptions.key, key))
    .limit(1);

  return row && toStoredSiteOption(row);
}

export async function listSiteOptions(): Promise<StoredSiteOption[]> {
  const rows = await db.select().from(siteOptions);
  return rows.map(toStoredSiteOption);
}

// One multi-row upsert rather than a transaction of singles: atomic by
// definition, one round trip, and no interleaving with a concurrent writer.
export async function upsertSiteOptions(
  pairs: SiteOptionPair[],
  executor: DbExecutor = db
): Promise<void> {
  if (pairs.length === 0) return;

  const now = new Date();

  await executor
    .insert(siteOptions)
    .values(pairs.map(({ key, value }) => ({ key, value, updatedAt: now })))
    .onConflictDoUpdate({
      target: siteOptions.key,
      // Excluded is the row that failed to insert, so one statement can write a
      // different value per key.
      set: { value: sql`excluded.value`, updatedAt: now },
    });
}

export async function deleteSiteOptions(keys: string[], executor: DbExecutor = db): Promise<string[]> {
  if (keys.length === 0) return [];

  const deleted = await executor
    .delete(siteOptions)
    .where(inArray(siteOptions.key, keys))
    .returning({ key: siteOptions.key });

  return deleted.map((row) => row.key);
}
