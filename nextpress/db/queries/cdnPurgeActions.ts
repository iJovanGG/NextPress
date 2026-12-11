import { eq, inArray, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { cdnPurgeActions } from "../schema/cdnPurgeActions";
import { systemState } from "../schema/systemState";

export const CDN_PURGE_LOCK = "nextpress:cdn-purge";
const LAST_REQUEST_KEY = "cdn:lastPurgeRequestAt";

export interface DueCdnPurge {
  id: number;
  action: string;
}

// What one locked run of the purge job can do. All times come from the database clock, so
// the clocks of the instances do not matter.
export interface CdnPurgeRun {
  isInsideInterval(intervalSeconds: number): Promise<boolean>;
  listDue(delaySeconds: number): Promise<DueCdnPurge[]>;
  deleteDue(ids: number[]): Promise<void>;
  markRequested(): Promise<void>;
}

export async function addCdnPurgeAction(action: string, executor: DbExecutor = db): Promise<void> {
  await executor.insert(cdnPurgeActions).values({ action });
}

export async function countCdnPurgeActions(): Promise<number> {
  const counted = await db.select({ total: sql<number>`count(*)::int` }).from(cdnPurgeActions);
  return counted[0]?.total ?? 0;
}

// Undefined before the first request.
export async function getLastCdnPurgeRequestAt(): Promise<Date | undefined> {
  const found = await db.select({ value: systemState.value }).from(systemState).where(eq(systemState.key, LAST_REQUEST_KEY));
  const stored = found[0]?.value;
  return typeof stored === "string" ? new Date(stored) : undefined;
}

// Runs the callback only if no other instance holds the lock. The lock lasts until the transaction
// ends, so it also covers the request to Cloudflare.
export async function withCdnPurgeLock(run: (purge: CdnPurgeRun) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    const lock = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${CDN_PURGE_LOCK})) as locked`);
    if (lock[0]?.locked !== true) return;

    await run({
      async isInsideInterval(intervalSeconds) {
        const found = await tx.execute(sql`
          select now() - (value #>> '{}')::timestamptz < make_interval(secs => ${intervalSeconds}::double precision) as inside
          from system_state where key = ${LAST_REQUEST_KEY}`);
        return found[0]?.inside === true;
      },
      async listDue(delaySeconds) {
        return tx
          .select({ id: cdnPurgeActions.id, action: cdnPurgeActions.action })
          .from(cdnPurgeActions)
          .where(sql`${cdnPurgeActions.requestedOn} <= now() - make_interval(secs => ${delaySeconds}::double precision)`)
          .orderBy(cdnPurgeActions.id);
      },
      async deleteDue(ids) {
        if (ids.length > 0) await tx.delete(cdnPurgeActions).where(inArray(cdnPurgeActions.id, ids));
      },
      async markRequested() {
        // now() is the start of this run, the same clock the interval gate reads, so a slow request does not skip the next tick.
        const now = sql`to_jsonb(now())`;
        await tx
          .insert(systemState)
          .values({ key: LAST_REQUEST_KEY, value: now })
          .onConflictDoUpdate({ target: systemState.key, set: { value: now } });
      },
    });
  });
}
