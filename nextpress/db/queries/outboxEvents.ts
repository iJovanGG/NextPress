import { asc, gt, lt, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { outboxEvents } from "../schema/outboxEvents";

export interface OutboxEvent {
  id: number;
  instanceId: string;
  channel: string;
  payload: unknown;
}

// Any fixed number: it only has to be the same for every writer.
const OUTBOX_LOCK_KEY = 7_283_410;
export const OUTBOX_WAKE_UP_CHANNEL = "nextpress_outbox";

// The lock is held to the commit, so events commit in ID order: a reader that
// has seen id N never has an event below N still to come.
export async function insertOutboxEvent(
  tx: DbExecutor,
  instanceId: string,
  channel: string,
  payload: unknown
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${OUTBOX_LOCK_KEY})`);
  await tx.insert(outboxEvents).values({ instanceId, channel, payload });
  await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_UP_CHANNEL}, '')`);
}

export async function listOutboxEventsAfter(afterId: number, limit: number): Promise<OutboxEvent[]> {
  const rows = await db
    .select()
    .from(outboxEvents)
    .where(gt(outboxEvents.id, afterId))
    .orderBy(asc(outboxEvents.id))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    instanceId: row.instanceId,
    channel: row.channel,
    payload: row.payload,
  }));
}

export async function deleteOutboxEventsOlderThan(cutoff: Date): Promise<void> {
  await db.delete(outboxEvents).where(lt(outboxEvents.createdAt, cutoff));
}

export async function getNewestOutboxEventId(): Promise<number> {
  const [newest] = await db
    .select({ id: sql<number>`coalesce(max(${outboxEvents.id}), 0)::float8` })
    .from(outboxEvents);

  return newest.id;
}
